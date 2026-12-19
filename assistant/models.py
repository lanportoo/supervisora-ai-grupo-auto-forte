from pathlib import Path
from urllib.request import urlopen
from shutil import copyfileobj
from hashlib import file_digest
from time import sleep
import os
root = Path(os.getenv('MODELS','models'))
def retrieve(folder, repo, revision, files):
    (root/folder).mkdir(exist_ok=True,parents=True)
    for path, size, sha in files:
        out=root/folder/Path(path).name
        for n in range(3):
            try:
                if not out.exists() or out.stat().st_size!=size:
                    with urlopen(f'https://huggingface.co/{repo}/resolve/{revision}/{path}',timeout=120) as r, out.open('wb') as f:
                        copyfileobj(r,f)
                if out.stat().st_size!=size: raise ValueError('size')
                with out.open('rb') as f:
                    if sha and file_digest(f,'sha256').hexdigest()!=sha: raise ValueError('hash')
                print(out, flush=True)
                break
            except Exception:
                out.unlink(missing_ok=True)
                if n==2: raise
                sleep(2)
retrieve('speech','Systran/faster-whisper-base','ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66',[
 ('config.json',2309,''),('tokenizer.json',2203239,''),('vocabulary.txt',459861,''),
 ('model.bin',145217532,'d01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9')])
retrieve('intent','Xenova/paraphrase-multilingual-MiniLM-L12-v2','2c4055b12046f11709e9df2c122e59ffbdc2f900',[
 ('tokenizer.json',17082913,'b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441'),
 ('onnx/model_quantized.onnx',118308126,'66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc')])
