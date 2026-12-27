"""Motor local de imagem. Entrada: um JSON pelo stdin; saída: um PNG RGB."""
import io
import json
import os
import sys
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")


def render(job, step, fraction):
    from diffusers import StableDiffusionXLPipeline
    import torch

    root = Path(os.environ["MODEL_DIR"])
    if not root.is_absolute() or not (root / "model_index.json").is_file():
        raise ValueError("modelo local")
    if not torch.cuda.is_available():
        raise RuntimeError("perfil de bancada indisponível")
    if not 0 < fraction <= 0.8:
        raise ValueError("VRAM")
    torch.cuda.set_per_process_memory_fraction(fraction, 0)
    torch.set_num_threads(max(1, min(4, (os.cpu_count() or 2) // 2)))
    pipe = StableDiffusionXLPipeline.from_pretrained(
        str(root), local_files_only=True, use_safetensors=True,
        torch_dtype=torch.float16, variant="fp16",
    )
    pipe.set_progress_bar_config(disable=True)
    pipe.enable_model_cpu_offload()
    pipe.enable_vae_slicing()
    pipe.enable_vae_tiling()
    with torch.inference_mode():
        image = pipe(prompt=job["prompt"], width=job["width"], height=job["height"],
                     num_inference_steps=25, callback_on_step_end=step, num_images_per_prompt=1).images[0]
    buf = io.BytesIO()
    image.convert("RGB").save(buf, format="PNG")
    return buf.getvalue()


if __name__ == "__main__":
    from governor import operate
    cli = sys.argv[1:]
    output = os.dup(1)
    os.dup2(2, 1)
    try:
        with os.fdopen(output, "wb") as stream:
            if cli:
                with os.fdopen(os.dup(stream.fileno()),"w",encoding="utf-8") as visible:
                    sys.stdout = visible
                    code = operate(cli,render)
                    visible.flush()
                    sys.stdout = sys.stderr
                    sys.exit(code or 0)
            stream.write(operate([],render))
    except Exception:
        print("Motor indisponível. Confira perfil, sensores, dependências e modelo.", file=sys.stderr)
        sys.exit(1)
