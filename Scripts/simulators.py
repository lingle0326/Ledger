"""Prefer the smallest and largest iPhones in the newest installed iOS runtime."""
import json, re, sys

def phones(device_map):
    candidates = []
    for runtime, devices in device_map.items():
        version = re.search(r"iOS-(\d+)-(\d+)", runtime)
        if not version or int(version[1]) < 17:
            continue
        for device in devices:
            if device.get("isAvailable", True) and device["name"].startswith("iPhone"):
                candidates.append((tuple(map(int, version.groups())), device))
    if not candidates:
        raise SystemExit("No iOS 17+ iPhone. Install an iOS Simulator runtime in Xcode.")
    latest = max(v for v, _ in candidates)
    available = [d for v, d in candidates if v == latest]
    def rank(d):
        name = d["name"]
        return (0 if "SE" in name or "mini" in name else 3 if "Max" in name else
                2 if "Plus" in name or "Air" in name else 1, name)
    available.sort(key=rank)
    return [available[0]["udid"], available[-1]["udid"]]

if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as src:
        print(*phones(json.load(src)["devices"]), sep="\n")
