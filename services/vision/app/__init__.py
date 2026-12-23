import os

# Los builds oficiales de ONNX Runtime envían telemetría a Microsoft por defecto (onnxruntime/
# Privacy.md). Debe fijarse antes del primer `import onnxruntime`.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"
