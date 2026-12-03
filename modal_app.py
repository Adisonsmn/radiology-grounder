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

    @app.cls(gpu="T4", volumes={"/models": weights}, min_containers=0)
    class Web:
        @modal.enter()
        def load(self):
            # Load weights once per container (Engine.load is idempotent; the FastAPI lifespan
            # calling it again is a no-op).
            from backend.engine import Engine
            self.engine = Engine(model_dir="/models/radiology_grounder_ft_tiny")
            self.engine.load()

        @modal.asgi_app()
        def web(self):
            from backend.api import build_app
            return build_app(self.engine, static_dir="/app/frontend/dist")

TODO:
- Create the Modal Volume and upload weights with `modal volume put` (outside git).
- Build the frontend (`npm run build`) before `modal deploy modal_app.py`.
- Pick GPU type, timeouts and container scaling.
- Keep uploads in memory only (already enforced in backend/api.py).
"""
