import uuid
import numpy as np
from pathlib import Path
from typing import List, Dict, Optional
from PIL import Image, ImageOps
import onnxruntime as ort
from backend.app.core.config import DATA_DIR, get_ort_providers

FACES_DIR = DATA_DIR / "cache" / "faces"
FACES_DIR.mkdir(parents=True, exist_ok=True)
MODELS_DIR = Path(__file__).parent.parent / "models"
SCRFD_MODEL_PATH = MODELS_DIR / "scrfd_10g.onnx"
RECOG_MODEL_PATH = MODELS_DIR / "arcface_r50.onnx"

# Standard ArcFace 112x112 5-point reference landmarks (left eye, right eye, nose, left mouth, right mouth)
ARCFACE_DST = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float32,
)

# Cosine similarity threshold for 5-point aligned MobileFaceNet (w600k_mbf)
FACE_MATCH_THRESHOLD = 0.42


def _estimate_similarity_transform(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """
    Estimates a 2D similarity transform (rotation + uniform scale + translation)
    mapping src (5, 2) -> dst (5, 2) using Umeyama's least-squares method.
    Returns 2x3 affine matrix M.
    """
    num = src.shape[0]
    src_mean = src.mean(axis=0)
    dst_mean = dst.mean(axis=0)
    src_demean = src - src_mean
    dst_demean = dst - dst_mean

    A = (dst_demean.T @ src_demean) / num
    d = np.ones((2,), dtype=np.float64)
    if np.linalg.det(A) < 0:
        d[1] = -1

    U, S, Vt = np.linalg.svd(A)
    rank = np.linalg.matrix_rank(A)
    if rank == 0:
        return np.array([[1, 0, 0], [0, 1, 0]], dtype=np.float64)
    elif rank == 1:
        if np.linalg.det(U) * np.linalg.det(Vt) > 0:
            R = U @ Vt
        else:
            s = d[1]
            d[1] = -1
            R = U @ np.diag(d) @ Vt
            d[1] = s
    else:
        R = U @ np.diag(d) @ Vt

    var_src = np.sum(src_demean ** 2) / num
    scale = (1.0 / (var_src + 1e-8)) * np.sum(S * d)
    t = dst_mean - scale * (R @ src_mean)

    M = np.zeros((2, 3), dtype=np.float64)
    M[:, :2] = scale * R
    M[:, 2] = t
    return M


def _align_face_pil(img: Image.Image, landmarks: np.ndarray, out_size: int = 112) -> Image.Image:
    """Warps a PIL image using the inverse similarity transform to produce an aligned 112x112 face."""
    M = _estimate_similarity_transform(landmarks.astype(np.float64), ARCFACE_DST.astype(np.float64))
    # PIL Image.transform(AFFINE) expects the inverse matrix (dst -> src) as (a, b, c, d, e, f)
    M_full = np.vstack([M, [0.0, 0.0, 1.0]])
    M_inv = np.linalg.inv(M_full)
    coeffs = (
        float(M_inv[0, 0]),
        float(M_inv[0, 1]),
        float(M_inv[0, 2]),
        float(M_inv[1, 0]),
        float(M_inv[1, 1]),
        float(M_inv[1, 2]),
    )
    return img.transform((out_size, out_size), Image.Transform.AFFINE, coeffs, resample=Image.Resampling.BILINEAR)


class FaceDetector:
    """
    InsightFace-grade two-stage on-device Face Pipeline (pure ONNX + NumPy + PIL):
      1. SCRFD-500M: detects faces + 5 facial landmarks
      2. Umeyama 5-point similarity alignment -> 112x112 canonical face
      3. MobileFaceNet (w600k_mbf): extracts 512-dim L2-normalized identity embedding
    """

    def __init__(self):
        self.det_session: Optional[ort.InferenceSession] = None
        self.recog_session: Optional[ort.InferenceSession] = None
        self._center_cache: Dict[tuple, np.ndarray] = {}
        self.reload()

    def reload(self):
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 4
        providers = get_ort_providers()
        if SCRFD_MODEL_PATH.exists():
            self.det_session = ort.InferenceSession(
                str(SCRFD_MODEL_PATH), opts, providers=providers
            )
        if RECOG_MODEL_PATH.exists():
            self.recog_session = ort.InferenceSession(
                str(RECOG_MODEL_PATH), opts, providers=providers
            )

    def _get_anchor_centers(self, height: int, width: int, stride: int, num_anchors: int = 2) -> np.ndarray:
        key = (height, width, stride, num_anchors)
        if key in self._center_cache:
            return self._center_cache[key]
        y, x = np.mgrid[:height, :width]
        centers = np.stack([x, y], axis=-1).astype(np.float32) * stride
        centers = np.repeat(centers.reshape(-1, 2), num_anchors, axis=0)
        self._center_cache[key] = centers
        return centers

    def embed_aligned_face(self, aligned_img: Image.Image) -> Optional[np.ndarray]:
        """Extracts a 512-dim L2-normalized identity vector from a 5-point aligned 112x112 RGB face."""
        if not self.recog_session:
            return None
        try:
            rgb = aligned_img.convert("RGB")
            if rgb.size != (112, 112):
                rgb = ImageOps.fit(rgb, (112, 112), Image.Resampling.BILINEAR)
            arr = np.asarray(rgb, dtype=np.float32)
            # InsightFace w600k_mbf expects RGB normalized (x - 127.5) / 127.5
            arr = (arr - 127.5) / 127.5
            arr = np.transpose(arr, (2, 0, 1))
            tensor = np.expand_dims(arr, axis=0)
            input_name = self.recog_session.get_inputs()[0].name
            vec = self.recog_session.run(None, {input_name: tensor})[0][0].astype(np.float32)
            norm = np.linalg.norm(vec)
            return vec / (norm + 1e-8)
        except Exception as e:
            print(f"[FaceDetector] embed_aligned_face error: {e}")
            return None

    def detect_faces(self, image_path: Path, conf_threshold: float = 0.62) -> List[Dict]:
        if not self.det_session or not image_path.exists():
            return []

        try:
            with Image.open(image_path) as img:
                img = ImageOps.exif_transpose(img).convert("RGB")
                orig_w, orig_h = img.size

                # Letterbox resize to 640x640 preserving aspect ratio
                input_size = 640
                scale = min(input_size / orig_w, input_size / orig_h)
                new_w = int(orig_w * scale)
                new_h = int(orig_h * scale)
                resized = img.resize((new_w, new_h), Image.Resampling.BILINEAR)

                canvas = Image.new("RGB", (input_size, input_size), (0, 0, 0))
                canvas.paste(resized, (0, 0))

                arr = np.asarray(canvas, dtype=np.float32)
                arr = (arr - 127.5) / 128.0
                arr = np.transpose(arr, (2, 0, 1))
                input_tensor = np.expand_dims(arr, axis=0)

                input_name = self.det_session.get_inputs()[0].name
                outputs = self.det_session.run(None, {input_name: input_tensor})

                # SCRFD 3 strides: 8, 16, 32 -> outputs[0..2]=scores, [3..5]=bboxes, [6..8]=kps
                strides = [8, 16, 32]
                all_boxes = []
                all_scores = []
                all_kps = []

                for idx, stride in enumerate(strides):
                    scores = outputs[idx].reshape(-1)
                    bbox_preds = outputs[idx + 3] * stride
                    kps_preds = outputs[idx + 6] * stride

                    fh, fw = input_size // stride, input_size // stride
                    centers = self._get_anchor_centers(fh, fw, stride, num_anchors=2)

                    pos_inds = np.where(scores >= conf_threshold)[0]
                    if len(pos_inds) == 0:
                        continue

                    c = centers[pos_inds]
                    bp = bbox_preds[pos_inds]
                    kp = kps_preds[pos_inds]

                    x1 = (c[:, 0] - bp[:, 0]) / scale
                    y1 = (c[:, 1] - bp[:, 1]) / scale
                    x2 = (c[:, 0] + bp[:, 2]) / scale
                    y2 = (c[:, 1] + bp[:, 3]) / scale
                    boxes = np.stack([x1, y1, x2, y2], axis=-1)

                    kps = np.zeros((len(pos_inds), 5, 2), dtype=np.float32)
                    for k in range(5):
                        kps[:, k, 0] = (c[:, 0] + kp[:, k * 2]) / scale
                        kps[:, k, 1] = (c[:, 1] + kp[:, k * 2 + 1]) / scale

                    all_boxes.append(boxes)
                    all_scores.append(scores[pos_inds])
                    all_kps.append(kps)

                if not all_boxes:
                    return []

                boxes = np.concatenate(all_boxes, axis=0)
                scores = np.concatenate(all_scores, axis=0)
                kps = np.concatenate(all_kps, axis=0)

                # NMS
                order = scores.argsort()[::-1]
                keep = []
                while order.size > 0:
                    i = order[0]
                    bw = boxes[i, 2] - boxes[i, 0]
                    bh = boxes[i, 3] - boxes[i, 1]
                    if bw >= 36 and bh >= 36:
                        keep.append(i)
                    if order.size == 1:
                        break
                    xx1 = np.maximum(boxes[i, 0], boxes[order[1:], 0])
                    yy1 = np.maximum(boxes[i, 1], boxes[order[1:], 1])
                    xx2 = np.minimum(boxes[i, 2], boxes[order[1:], 2])
                    yy2 = np.minimum(boxes[i, 3], boxes[order[1:], 3])
                    inter = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
                    area_i = max(1.0, bw * bh)
                    area_o = np.maximum(1.0, (boxes[order[1:], 2] - boxes[order[1:], 0]) * (boxes[order[1:], 3] - boxes[order[1:], 1]))
                    iou = inter / (area_i + area_o - inter + 1e-6)
                    inds = np.where(iou <= 0.40)[0]
                    order = order[inds + 1]

                results = []
                for idx in keep:
                    b = [
                        max(0, int(boxes[idx, 0])),
                        max(0, int(boxes[idx, 1])),
                        min(orig_w, int(boxes[idx, 2])),
                        min(orig_h, int(boxes[idx, 3])),
                    ]
                    face_id = str(uuid.uuid4())[:12]

                    # 5-point aligned 112x112 face for ArcFace recognition
                    aligned = _align_face_pil(img, kps[idx], out_size=112)
                    embedding = self.embed_aligned_face(aligned)

                    # Save crisp avatar thumbnail with 20% margin for UI display
                    pad_x = int((b[2] - b[0]) * 0.20)
                    pad_y = int((b[3] - b[1]) * 0.20)
                    cx1 = max(0, b[0] - pad_x)
                    cy1 = max(0, b[1] - pad_y)
                    cx2 = min(orig_w, b[2] + pad_x)
                    cy2 = min(orig_h, b[3] + pad_y)
                    thumb_crop = ImageOps.fit(img.crop((cx1, cy1, cx2, cy2)), (160, 160), Image.Resampling.LANCZOS)
                    thumb_path = FACES_DIR / f"{face_id}.webp"
                    thumb_crop.save(thumb_path, "WEBP", quality=85)

                    results.append({
                        "id": face_id,
                        "box": b,
                        "confidence": float(scores[idx]),
                        "thumb_path": str(thumb_path),
                        "embedding": embedding,
                    })

                return results
        except Exception as e:
            print(f"[FaceDetector] Error on {image_path}: {e}")
            return []

    def match_or_create_person(self, cursor, face_id: str, embedding: Optional[np.ndarray]) -> str:
        """Matches a new face embedding against existing People centroids in SQLite."""
        if embedding is None or np.linalg.norm(embedding) == 0:
            cursor.execute("SELECT id FROM people LIMIT 1")
            row = cursor.fetchone()
            if row:
                return row["id"]
            person_id = str(uuid.uuid4())[:8]
            cursor.execute(
                "INSERT INTO people (id, name, kind, cover_face_id) VALUES (?, ?, 'person', ?)",
                (person_id, "Person 1", face_id),
            )
            return person_id

        cursor.execute(
            "SELECT person_id, embedding_blob FROM faces WHERE person_id IS NOT NULL AND embedding_blob IS NOT NULL"
        )
        rows = cursor.fetchall()
        person_vecs: Dict[str, List[np.ndarray]] = {}
        for r in rows:
            vec = np.frombuffer(r["embedding_blob"], dtype=np.float32)
            if vec.shape[0] == embedding.shape[0]:
                person_vecs.setdefault(r["person_id"], []).append(vec)

        best_person_id = None
        best_sim = -1.0
        for pid, vecs in person_vecs.items():
            centroid = np.mean(vecs, axis=0)
            centroid = centroid / (np.linalg.norm(centroid) + 1e-8)
            sim = float(np.dot(centroid, embedding))
            if sim > best_sim:
                best_sim = sim
                best_person_id = pid

        if best_person_id and best_sim >= FACE_MATCH_THRESHOLD:
            return best_person_id

        cursor.execute("SELECT COUNT(*) as cnt FROM people")
        count = cursor.fetchone()["cnt"]
        person_id = str(uuid.uuid4())[:8]
        cursor.execute(
            "INSERT INTO people (id, name, kind, cover_face_id) VALUES (?, ?, 'person', ?)",
            (person_id, f"Person {count + 1}", face_id),
        )
        return person_id


def cluster_faces_agglomerative(
    embeddings: np.ndarray, threshold: float = 0.42
) -> List[List[int]]:
    """
    Pure-NumPy connected-components / centroid-merge clustering on L2-normalized face vectors.
    Groups faces of the same person cleanly without greedy order fragmentation.
    """
    n = embeddings.shape[0]
    if n == 0:
        return []

    # Step 1: Build adjacency where cosine similarity >= threshold
    sim_matrix = embeddings @ embeddings.T
    visited = [False] * n
    clusters: List[List[int]] = []

    for i in range(n):
        if visited[i]:
            continue
        # BFS connected component with direct similarity >= threshold
        comp = []
        queue = [i]
        visited[i] = True
        while queue:
            curr = queue.pop(0)
            comp.append(curr)
            neighbors = np.where(sim_matrix[curr] >= threshold)[0]
            for nb in neighbors:
                if not visited[nb]:
                    # Guard against transitive drift: ensure candidate is close to cluster centroid
                    comp_centroid = np.mean(embeddings[comp], axis=0)
                    comp_centroid /= np.linalg.norm(comp_centroid) + 1e-8
                    if float(np.dot(comp_centroid, embeddings[nb])) >= (threshold - 0.04):
                        visited[nb] = True
                        queue.append(int(nb))
        clusters.append(comp)

    # Sort largest clusters first
    clusters.sort(key=len, reverse=True)
    return clusters


face_detector = FaceDetector()
