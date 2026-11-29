import numpy as np
from pathlib import Path
from typing import List, Dict, Tuple, Optional
from PIL import Image, ImageOps
import onnxruntime as ort
from tokenizers import Tokenizer
from backend.app.core.config import get_ort_providers

MODELS_DIR = Path(__file__).parent.parent / "models"
VISION_MODEL_PATH = MODELS_DIR / "siglip_vision.onnx"
TEXT_MODEL_PATH = MODELS_DIR / "siglip_text.onnx"
TOKENIZER_PATH = MODELS_DIR / "siglip_tokenizer.json"

# 6 Core Categories
CATEGORY_PROMPTS: Dict[str, str] = {
    "People": "a photo of people, person, portrait, friends, or family",
    "Nature": "a photo of nature, beach, ocean, mountains, trees, sky, or landscape",
    "Food": "a photo of food, meal, restaurant dish, drink, or dining",
    "Buildings": "a photo of buildings, architecture, street, city, hotel, or temple",
    "Documents": "a photo of a document, text page, screenshot, receipt, or notes",
    "Animals": "a photo of an animal, pet, dog, cat, bird, or wildlife",
}

# Rich scene/activity descriptors for automatic AI captioning & tagging
CONCEPT_PROMPTS: List[Tuple[str, str]] = [
    ("Beach & Ocean", "a photo at the beach by the ocean or sea with sand and waves"),
    ("Sunset & Golden Hour", "a photo during sunset, sunrise, or warm golden hour sky"),
    ("Group of Friends", "a group photo of friends or family smiling together"),
    ("Portrait", "a close-up portrait of a person looking at the camera"),
    ("Selfie", "a selfie photo taken by a person holding the camera"),
    ("Celebration & Party", "a party, celebration, festival, or New Year event with lights"),
    ("Travel & Vacation", "a travel vacation sightseeing photo at a tourist destination"),
    ("Mountains & Hills", "a scenic view of mountains, hills, or valley landscape"),
    ("City & Street", "an urban city street, buildings, or town view"),
    ("Temple & Monument", "a temple, monument, palace, or historical architecture"),
    ("Resort & Pool", "a resort, hotel, or swimming pool area"),
    ("Dining & Food", "people eating food, restaurant table, or delicious meal"),
    ("Night & Lights", "a nighttime photo with city lights, indoor lighting, or evening sky"),
    ("Lush Greenery", "trees, forest, garden, park, or green nature"),
    ("Waterfront & Boat", "a boat, lake, river, or waterfront scenery"),
    ("Traditional Attire", "people wearing traditional Indian or cultural festive clothing"),
    ("Indoor Gathering", "an indoor family gathering, living room, or home celebration"),
    ("Outdoor Adventure", "an outdoor daytime adventure or walking excursion"),
    ("Document or Screen", "a screenshot, scanned paper document, or text"),
    ("Pet or Animal", "a cute dog, cat, bird, or animal"),
]


class RealAIEngine:
    """
    Production-grade Multimodal Vision-Language Engine using Google SigLIP (768-dim)
    running on ONNX Runtime (CUDA GPU -> DirectML GPU -> Multi-core CPU).
    """

    def __init__(self):
        self.vector_dim = 768
        self.vision_session: Optional[ort.InferenceSession] = None
        self.text_session: Optional[ort.InferenceSession] = None
        self.tokenizer: Optional[Tokenizer] = None
        self.is_ready = False

        self._category_labels: List[str] = []
        self._category_matrix: Optional[np.ndarray] = None
        self._concept_labels: List[str] = []
        self._concept_matrix: Optional[np.ndarray] = None

        self._load_models()

    def _load_models(self):
        try:
            opts = ort.SessionOptions()
            opts.intra_op_num_threads = 4
            providers = get_ort_providers()

            if VISION_MODEL_PATH.exists():
                self.vision_session = ort.InferenceSession(
                    str(VISION_MODEL_PATH), opts, providers=providers
                )
            if TEXT_MODEL_PATH.exists() and TOKENIZER_PATH.exists():
                self.text_session = ort.InferenceSession(
                    str(TEXT_MODEL_PATH), opts, providers=providers
                )
                self.tokenizer = Tokenizer.from_file(str(TOKENIZER_PATH))
                self.tokenizer.enable_truncation(max_length=64)
                self.tokenizer.enable_padding(length=64, pad_id=1)

            if self.vision_session and self.text_session and self.tokenizer:
                self.is_ready = True
                self._precompute_prompt_embeddings()
                print(f"[RealAIEngine] Google SigLIP 768-dim loaded ({providers[0]}).")
        except Exception as e:
            print(f"[RealAIEngine] Failed to load SigLIP models: {e}")

    def _precompute_prompt_embeddings(self):
        self._category_labels = list(CATEGORY_PROMPTS.keys())
        cat_vecs = [self.encode_text(CATEGORY_PROMPTS[k], ensemble=False) for k in self._category_labels]
        self._category_matrix = np.stack(cat_vecs, axis=0)

        self._concept_labels = [label for label, _ in CONCEPT_PROMPTS]
        con_vecs = [self.encode_text(prompt, ensemble=False) for _, prompt in CONCEPT_PROMPTS]
        self._concept_matrix = np.stack(con_vecs, axis=0)

    def encode_image(self, image_path: Path) -> np.ndarray:
        """Encodes an image into an L2-normalized 768-dim SigLIP embedding."""
        if not self.vision_session or not image_path.exists():
            return np.zeros(self.vector_dim, dtype=np.float32)

        try:
            with Image.open(image_path) as img:
                img = ImageOps.exif_transpose(img).convert("RGB")
                img = ImageOps.fit(img, (224, 224), Image.Resampling.BICUBIC)
                # SigLIP normalization: (pixel / 255.0 - 0.5) / 0.5
                arr = (np.asarray(img, dtype=np.float32) / 127.5) - 1.0
                arr = np.transpose(arr, (2, 0, 1))
                pixel_values = np.expand_dims(arr, axis=0).astype(np.float32)

                outputs = self.vision_session.run(None, {"pixel_values": pixel_values})
                # outputs[1] is pooler_output (batch_size, 768)
                vec = outputs[1][0].astype(np.float32)
                norm = np.linalg.norm(vec)
                return vec / (norm + 1e-8)
        except Exception as e:
            print(f"[RealAIEngine] encode_image error on {image_path}: {e}")
            return np.zeros(self.vector_dim, dtype=np.float32)

    def _encode_single_text(self, text: str) -> np.ndarray:
        encoded = self.tokenizer.encode(text.strip())
        input_ids = np.array([encoded.ids[:64]], dtype=np.int64)
        outputs = self.text_session.run(None, {"input_ids": input_ids})
        vec = outputs[1][0].astype(np.float32)
        norm = np.linalg.norm(vec)
        return vec / (norm + 1e-8)

    def encode_text(self, text: str, ensemble: bool = True) -> np.ndarray:
        """Encodes a natural language query into an L2-normalized 768-dim SigLIP embedding."""
        if not self.text_session or not self.tokenizer or not text.strip():
            return np.zeros(self.vector_dim, dtype=np.float32)

        try:
            q = text.strip()
            if not ensemble or len(q.split()) >= 5:
                return self._encode_single_text(q)

            # Prompt ensembling boosts short query retrieval precision
            v1 = self._encode_single_text(q)
            v2 = self._encode_single_text(f"a photo of {q}")
            combined = (v1 + v2) * 0.5
            norm = np.linalg.norm(combined)
            return combined / (norm + 1e-8)
        except Exception as e:
            print(f"[RealAIEngine] encode_text error: {e}")
            return np.zeros(self.vector_dim, dtype=np.float32)

    def analyze_image_semantics(self, image_vec: np.ndarray) -> Tuple[str, str, List[str]]:
        """
        Zero-shot AI Categorization & Scene Captioning from a 768-dim SigLIP embedding.
        Returns: (ai_category, ai_caption, ai_tags)
        """
        if (
            self._category_matrix is None
            or self._concept_matrix is None
            or np.linalg.norm(image_vec) == 0
        ):
            return ("Moments", "Personal Memory", [])

        cat_scores = self._category_matrix @ image_vec
        best_cat_idx = int(np.argmax(cat_scores))
        ai_category = self._category_labels[best_cat_idx]

        con_scores = self._concept_matrix @ image_vec
        top_indices = np.argsort(con_scores)[::-1][:3]
        mean_c = float(np.mean(con_scores))
        std_c = float(np.std(con_scores))
        top_tags = [
            self._concept_labels[int(i)]
            for i in top_indices
            if con_scores[int(i)] >= mean_c + 0.8 * std_c
        ]
        if not top_tags:
            top_tags = [self._concept_labels[int(top_indices[0])]]

        ai_caption = " · ".join(top_tags)
        return (ai_category, ai_caption, top_tags)


ai_engine = RealAIEngine()
