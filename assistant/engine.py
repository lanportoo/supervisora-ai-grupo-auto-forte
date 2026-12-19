"""Serviço interno sem acesso às bases, ao Wit ou a ferramentas de ação."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore
import json
import os
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from faster_whisper import WhisperModel

root = Path(os.getenv("MODELS", "models"))
samples = {
    "work": ["Quais atendimentos estão atrasados e quem precisa de resposta agora?", "Por onde devo começar hoje?", "Onde estão os gargalos da operação?", "Mostre os casos que precisam da minha atenção", "Quem está esperando retorno?", "Onde a fila está travada?"],
    "why": ["Por que esse é o primeiro?", "Qual a razão da prioridade desse chamado?", "O que torna este caso mais urgente que os demais?"],
    "analysis": ["Analise a conversa", "Resuma a troca de mensagens", "Me conte o que aconteceu com este cliente", "O que ele pediu?"],
    "draft": ["O que eu poderia responder?", "Sugira um texto para o associado", "Como devo abordar esse cliente?", "Me ajude a escrever uma resposta"],
    "metrics": ["Me explique os indicadores do painel", "Como interpretar essas métricas?", "O que significa cada número?", "Como é calculado o SLA?"],
    "sales": ["Que oportunidades comerciais ficaram esquecidas?", "Quais propostas precisam de follow-up?", "Quais leads precisam de contato?"],
    "return": ["Quem escreveu de novo depois de ser atendido?", "Quais clientes voltaram a falar?", "Retornos que precisam de resposta"],
    "first": ["Quem nunca recebeu atendimento?", "Quais clientes precisam da primeira resposta?"],
}
opts = ort.SessionOptions()
opts.intra_op_num_threads = 2
opts.inter_op_num_threads = 1
session = ort.InferenceSession(str(root/"intent"/"model_quantized.onnx"), opts, providers=["CPUExecutionProvider"])
tokenizer = Tokenizer.from_file(str(root/"intent"/"tokenizer.json"))
tokenizer.enable_truncation(max_length=128)

def embed(text):
    tok = tokenizer.encode(text)
    vals = {"input_ids": tok.ids, "attention_mask": tok.attention_mask, "token_type_ids": tok.type_ids}
    inputs = {i.name: np.array([vals[i.name]], dtype=np.int64) for i in session.get_inputs()}
    vec = session.run(None, inputs)[0][0].mean(axis=0)
    return vec / max(np.linalg.norm(vec), 1e-8)

vectors = [(key, embed(line)) for key, lines in samples.items() for line in lines]
speech = WhisperModel(str(root/"speech"), device="cpu", compute_type="int8", cpu_threads=2, local_files_only=True)
def intent(text):
    vec = embed(text)
    scores = {key: -1.0 for key in samples}
    for name, ref in vectors:
        scores[name] = max(scores[name], float(vec @ ref))
    matches = sorted(((v, k) for k, v in scores.items()), reverse=True)
    best,key = matches[0]
    return {"intent": key if best >= 0.59 and best - matches[1][0] > .04 else "unknown"}

def hear(raw):
    audio = np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768
    if len(audio)<4000 or np.abs(audio).max()<0.008:
        return {"text":""}
    parts,_ = speech.transcribe(audio,language="pt",beam_size=3,condition_on_previous_text=False,vad_filter=True)
    text = " ".join(p.text.strip() for p in parts if p.no_speech_prob < .7)
    return {"text": text.strip()[:800]}

locks = {"/intent":BoundedSemaphore(2),"/speech":BoundedSemaphore(1)}
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(200 if self.path=="/ready" else 404,{})

    def do_POST(self):
        lock = locks.get(self.path)
        if not lock or not lock.acquire(blocking=False):
            return self.reply(429,{})
        try:
            self.connection.settimeout(10)
            n=int(self.headers.get("Content-Length",0))
            if not 0<n<=(1920000 if self.path=="/speech" else 4096):
                return self.reply(413,{})
            raw=self.rfile.read(n)
            out=hear(raw) if self.path=="/speech" else intent(raw.decode())
        except Exception:
            return self.reply(422,{})
        finally:
            lock.release()
        self.reply(200,out)

if __name__=="__main__":
    ThreadingHTTPServer((os.getenv("BIND","127.0.0.1"),8391),Handler).serve_forever()
