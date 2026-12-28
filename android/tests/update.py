"""Verificação conservadora de uma atualização do piloto, sem instalação."""
import re
import subprocess
import sys


def identity(path):
    sign = subprocess.check_output(["apksigner", "verify", "--print-certs", path], text=True)
    cert = re.findall(r"^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})$", sign, re.M)
    meta = subprocess.check_output(["aapt", "dump", "badging", path], text=True)
    package = re.search(r"package: name='([^']+)' versionCode='([0-9]+)'", meta)
    if len(cert) != 1 or not package:
        raise ValueError("Assinatura ou manifesto inválido")
    return package[1], cert[0], int(package[2])


def require_update(previous, target):
    if previous[0] != target[0]:
        raise ValueError("Pacotes diferentes: instalam lado a lado, não como atualização.")
    if previous[1] != target[1]:
        raise ValueError("Certificado diferente: esta não é uma atualização do piloto.")
    if previous[2] >= target[2]:
        raise ValueError("Aumente versionCode ao distribuir uma nova versão.")


if __name__ == "__main__":
    require_update(identity(sys.argv[1]),identity(sys.argv[2]))
    print("Mesmo pacote e certificado; versionCode superior.")
