#!/usr/bin/env python3
"""Talks to https://www.oahu.bike/api/ops for the Oahu E-bikes rental Hermes.

Standard library only. Needs two environment variables (set in the profile's .env):
  OAHU_OPS_SECRET   the same value as OPS_API_SECRET in Vercel
  OAHU_OPS_URL      optional, defaults to https://www.oahu.bike

Usage:
  bikes.py status                      # every bike, who has it, today's pickups, walk-ups
  bikes.py checklist morning|evening
  bikes.py activate 1 3 --spot magic --code 1=4821 --code 3=7390 [--until 17:00]
  bikes.py activate 1 --spot magic            # keeps the code already on file
  bikes.py deactivate 1 3          (or: all)
  bikes.py move 2 --spot kaimana
  bikes.py code 2 7788
  bikes.py rent 1 --days 3 [--who "Dave"] [--note "friend"]
  bikes.py rent 1 --until "2026-12-20 09:00"   # Hawaii time
  bikes.py return 1

Output is the server's JSON. Lockbox codes appear in `status`; only show them to the owner.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("OAHU_OPS_URL", "https://www.oahu.bike").rstrip("/")
SECRET = os.environ.get("OAHU_OPS_SECRET", "").strip()


def call(method, path, body=None):
    if not SECRET:
        sys.exit("OAHU_OPS_SECRET is not set. Add it to the profile .env and restart the gateway.")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        BASE + path,
        data=data,
        method=method,
        headers={
            "Authorization": "Bearer " + SECRET,
            "Content-Type": "application/json",
            "User-Agent": "oahu-bikes-hermes/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:300]
        sys.exit(f"HTTP {e.code} from {path}: {detail}")
    except Exception as e:  # network, DNS, timeout
        sys.exit(f"Couldn't reach {BASE}: {e}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("status")
    c = sub.add_parser("checklist"); c.add_argument("kind", choices=["morning", "evening"])

    a = sub.add_parser("activate")
    a.add_argument("bikes", nargs="+")
    a.add_argument("--spot")
    a.add_argument("--code", action="append", default=[], help="N=CODE per bike, or just CODE for all")
    a.add_argument("--until", help='last start time like "17:00"')

    for name in ("deactivate", "return"):
        d = sub.add_parser(name); d.add_argument("bikes", nargs="+")

    m = sub.add_parser("move"); m.add_argument("bikes", nargs="+"); m.add_argument("--spot", required=True)

    k = sub.add_parser("code"); k.add_argument("bike"); k.add_argument("code")

    r = sub.add_parser("rent")
    r.add_argument("bikes", nargs="+")
    r.add_argument("--days", type=float)
    r.add_argument("--hours", type=float)
    r.add_argument("--until", help='"YYYY-MM-DD HH:MM" in Hawaii time')
    r.add_argument("--who", default="")
    r.add_argument("--note", default="")

    args = ap.parse_args()

    if args.cmd == "status":
        out = call("GET", "/api/ops")
    elif args.cmd == "checklist":
        out = call("GET", f"/api/ops?checklist={args.kind}")
    else:
        body = {"action": args.cmd}
        if args.cmd == "code":
            body.update(bikes=args.bike, combo=args.code)
        else:
            body["bikes"] = " ".join(args.bikes)
        if args.cmd in ("activate", "move") and args.spot:
            body["spot"] = args.spot
        if args.cmd == "activate":
            if args.until:
                body["until"] = args.until
            combos, single = {}, None
            for item in args.code:
                if "=" in item:
                    n, v = item.split("=", 1)
                    combos[n.strip().lstrip("#")] = v.strip()
                else:
                    single = item.strip()
            if combos:
                body["combos"] = combos
            if single:
                body["combo"] = single
        if args.cmd == "rent":
            for key in ("days", "hours", "until", "who", "note"):
                v = getattr(args, key)
                if v not in (None, ""):
                    body[key] = v
        out = call("POST", "/api/ops", body)

    print(json.dumps(out, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
