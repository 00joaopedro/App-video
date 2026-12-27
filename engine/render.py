"""Motor local de imagem. Entrada: um JSON pelo stdin; saída: um PNG RGB."""
import io
import json
import os
import sys
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")


def render(job):
    from diffusers import StableDiffusionXLPipeline
    import torch

    root = Path(os.environ["MODEL_DIR"])
    if not root.is_absolute() or not (root / "model_index.json").is_file():
        raise ValueError("modelo local")
    if not torch.cuda.is_available():
        raise RuntimeError("perfil de bancada indisponível")
    pipe = StableDiffusionXLPipeline.from_pretrained(
        str(root), local_files_only=True, use_safetensors=True,
        torch_dtype=torch.float16, variant="fp16",
    )
    pipe.set_progress_bar_config(disable=True)
    pipe.enable_model_cpu_offload()
    pipe.enable_vae_slicing()
    with torch.inference_mode():
        image = pipe(prompt=job["prompt"], width=job["width"], height=job["height"],
                     num_inference_steps=25, num_images_per_prompt=1).images[0]
    buf = io.BytesIO()
    image.convert("RGB").save(buf, format="PNG")
    return buf.getvalue()


if __name__ == "__main__":
    # Bibliotecas podem escrever no stdout. Separar o protocolo antes de importá-las.
    output = os.dup(1)
    os.dup2(2, 1)
    try:
        data = json.loads(sys.stdin.buffer.read(16384))
        with os.fdopen(output, "wb") as stream:
            stream.write(render(data))
    except Exception:
        sys.exit(1)
