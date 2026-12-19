FROM python:3.12-slim-bookworm
WORKDIR /opt/agent
ENV OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false BIND=0.0.0.0 HF_HUB_OFFLINE=1
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --only-binary=:all: --no-cache-dir -r requirements.txt
COPY models.py ./
RUN python models.py
COPY engine.py ./
USER 65534:65534
CMD ["python","-B","engine.py"]
