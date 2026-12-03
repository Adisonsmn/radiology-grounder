"""Modal deployment (STUB).

Planned shape, to be implemented once the real Engine works:

    import modal

    image = (
        modal.Image.debian_slim(python_version="3.11")
        .pip_install_from_requirements("backend/requirements.txt")
        .pip_install_from_requirements("backend/requirements-model.txt")
        .add_local_dir("frontend/dist", "/app/frontend/dist")
        .add_local_python_source("backend")
    )
    weights = modal.Volume.from_name("radiology-grounder-weights")  # weights never go in git
    app = modal.App("radiology-grounder", image=image)

    @app.function(gpu="T4", volumes={"/models": weights}, min_containers=0)
    @modal.asgi_app()
    def web():
        from backend.api import build_app
        from backend.engine import Engine
        return build_app(Engine(model_dir="/models/grounding-dino"), static_dir="/app/frontend/dist")

TODO:
- Create the Modal Volume and upload weights with `modal volume put` (outside git).
- Build the frontend (`npm run build`) before `modal deploy modal_app.py`.
- Pick GPU type, timeouts and container scaling.
- Keep uploads in memory only (already enforced in backend/api.py).
"""
