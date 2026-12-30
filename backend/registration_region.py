"""Local signup check. No visitor addresses are stored or sent to a GeoIP provider.

African ranges derived from IP to Country Lite by DB-IP, https://db-ip.com/
CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
Refresh with python registration_region.py YYYY-MM dbip-country-lite-YYYY-MM.csv.gz
using the CSV from https://db-ip.com/db/download/ip-to-country-lite
"""
import gzip
import ipaddress
import os
from bisect import bisect_right
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).with_name("africa_ip_ranges.gz")
REQUIRED = "Un numéro WhatsApp est obligatoire pour les inscriptions depuis l’Afrique."


@lru_cache(maxsize=1)
def _ranges():
    ranges = {4: [], 6: []}
    with gzip.open(DATA, "rt", encoding="ascii") as source:
        for line in source:
            if line.startswith("#"):
                continue
            version, lo, hi = line.split()
            ranges[int(version)].extend((int(lo, 16), int(hi, 16) + 1))
    return ranges


def requires_whatsapp(request):
    peer = request.client.host if request.client else ""
    if os.getenv("RAILWAY_ENVIRONMENT_ID"):
        # Use the edge proxy's last hop, never the country chosen for checkout.
        peer = (request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
                or request.headers.get("x-real-ip", "").strip() or peer)
    try:
        addr = ipaddress.ip_address(peer)
    except ValueError:
        return False
    if addr.version == 6 and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    if not addr.is_global:
        return False
    return bool(bisect_right(_ranges()[addr.version], int(addr)) % 2)


def generate(month, source):
    import ast
    import csv
    import re
    if not re.fullmatch(r"20\d\d-(0[1-9]|1[0-2])", month):
        raise ValueError("Expected YYYY-MM")
    code = ast.parse(DATA.with_name("server.py").read_text())
    countries = next(set(ast.literal_eval(node.value.args[0])) for node in code.body
                     if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", None) == "AFRICA_PAYMENT_COUNTRIES")
    regions = []
    with gzip.open(source, "rt", encoding="ascii") as stream:
        for start, end, country in csv.reader(stream):
            if country not in countries:
                continue
            lo, hi = ipaddress.ip_address(start), ipaddress.ip_address(end)
            if lo.version != hi.version or int(lo) > int(hi):
                raise ValueError("Invalid address range")
            regions.append((lo.version, int(lo), int(hi)))
    merged = []
    for version, lo, hi in sorted(regions):
        if merged and merged[-1][0] == version and lo <= merged[-1][2] + 1:
            merged[-1][2] = max(merged[-1][2], hi)
        else:
            merged.append([version, lo, hi])
    if len(merged) < 1000 or {row[0] for row in merged} != {4,6}:
        raise ValueError("Incomplete country file")
    data = f"# DB-IP.com IP to Country Lite {month} CC BY 4.0 - filtered and merged African ranges\n"
    data += "".join(f"{version} {lo:x} {hi:x}\n" for version,lo,hi in merged)
    DATA.write_bytes(gzip.compress(data.encode("ascii"), mtime=0))


if __name__ == "__main__":
    import sys
    generate(*sys.argv[1:])
