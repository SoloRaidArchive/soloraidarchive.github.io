#!/usr/bin/env python3
"""Every VOD'd run in the raid archives, with the player who ran it - for the Raider Leaderboard.

Writes:
  csv/vod-authors.csv   Link, Player, Name   - who posted each VOD. A YouTube link is looked up once
                        (YouTube's public oEmbed: the channel's @handle and name, no API key);
                        an X / fixupx link names its poster in the URL; so does a TikTok video
                        link (tiktok.com/@handle/video/...: the account's @handle is the author,
                        its display name looked up through TikTok's public oEmbed), and a TikTok
                        short link (vm.tiktok.com/...) is looked up there for both; any other link
                        (Reddit, a short link) takes its author from the run's Notes - "Author: name". Rows
                        already here are kept, so each link is only ever looked up once, and a name
                        fixed by hand stays.
  csv/vod-runs.csv      Star, Run, Player, Link, Archive - one row per VOD:
                        Run = "Boss | Weather | Adventure effect | Moveset" (NAE = no adventure effect).

The leaderboard page (leaderboard.html) reads vod-runs.csv, vod-authors.csv and
csv/player-aliases.csv (one player's other accounts) and does the scoring itself.

    python generate_vod_runs.py            # look up new links, rewrite both CSVs
    python generate_vod_runs.py --offline  # no lookups (new YouTube links are left without a player)
"""
import csv, json, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ARCHIVES = [("csv/tier4-data.csv", "Mega"), ("csv/tier5-merged.csv", "Legendary"), ("csv/tier6-data.csv", "Mega Legendary & Elite")]
AUTHORS, RUNS = ROOT / "csv/vod-authors.csv", ROOT / "csv/vod-runs.csv"
AE = {"55e643e737": "Blade Boost", "396c21d1": "Shield Boost", "12ZtA4r_57": "Dynamic Punch+"}   # the archives store the effect's icon


def ae_of(v):
    for k, n in AE.items():
        if k in v:
            return n
    return v.strip() or "NAE"


def star_of(v):
    m = re.search(r"\d+(\.\d+)?", v or "")
    return m.group(0) if m else ""


def note_author(note):
    """ "Author: SpiritedBloom" (or "Author: @SpiritedBloom") in a run's Notes -> ("@SpiritedBloom", "SpiritedBloom").
    The name runs to the next comma, semicolon or "|"."""
    m = re.search(r"author\s*:\s*([^,;|\n]+)", note or "", re.I)
    if not m:
        return None
    name = m.group(1).strip().lstrip("@").strip()
    return ("@" + re.sub(r"\s+", "", name), name) if name else None


def youtube_id(u):
    m = re.search(r"(?:youtu\.be/|[?&]v=|/shorts/|/live/|/embed/)([A-Za-z0-9_-]{11})", u)
    return m.group(1) if m else None


def x_handle(u):
    m = re.match(r"https?://(?:www\.)?(?:x|twitter|fixupx|fxtwitter|vxtwitter)\.com/([^/?#]+)/status", u, re.I)
    return "@" + m.group(1) if m and m.group(1).lower() != "i" else None   # x.com/i/status/... names nobody


def tiktok_handle(u):
    """tiktok.com/@tenbatzu.sensei/video/7668... -> "@tenbatzu.sensei" (the account's handle)."""
    m = re.match(r"https?://(?:www\.|m\.)?tiktok\.com/(@[^/?#]+)/(?:video|photo)/", u, re.I)
    return urllib.parse.unquote(m.group(1)) if m else None


def tiktok_short(u):
    """A TikTok share link that doesn't name the account: vm.tiktok.com/..., vt.tiktok.com/..., tiktok.com/t/..."""
    return bool(re.match(r"https?://(?:(?:vm|vt)\.tiktok\.com/|(?:www\.)?tiktok\.com/t/)", u, re.I))


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def resolve_tiktok_short(link):
    """A share link (vm.tiktok.com/ZGd49DK6F/) redirects to the full video address,
    tiktok.com/@handle/video/..., which names the account. Read where it points without loading
    the video page (TikTok refuses most scripted page loads, not the short link's redirect)."""
    opener = urllib.request.build_opener(_NoRedirect)
    req = urllib.request.Request(link, method="HEAD", headers={"User-Agent": "Mozilla/5.0 (soloraidarchive-leaderboard)"})
    for _ in range(3):   # (a redirect can go through tiktok.com/t/... first)
        try:
            with opener.open(req, timeout=15) as r:
                where = r.geturl()
        except urllib.error.HTTPError as e:
            if e.code not in (301, 302, 303, 307, 308) or not e.headers.get("Location"):
                raise
            where = urllib.parse.urljoin(req.full_url, e.headers["Location"])
        if tiktok_handle(where):
            return where
        if where == req.full_url:
            break
        req = urllib.request.Request(where, method="HEAD", headers=req.headers)
    raise ValueError(f"the short link didn't lead to an account ({where})")


def lookup_tiktok_short(link):
    """A TikTok share link's poster: the handle from the full address it redirects to, the display
    name from oEmbed when it answers (else the handle). If the redirect can't be read, oEmbed with
    the share link itself."""
    try:
        full = resolve_tiktok_short(link)
    except Exception as e:
        print(f"  couldn't follow {link} ({e}); asking oEmbed")
        return lookup_tiktok(link)
    handle = tiktok_handle(full)
    try:
        h2, name = lookup_tiktok(full)
        if h2.lower() == handle.lower() and name:
            return handle, name
    except Exception as e:
        print(f"  TikTok name lookup failed for {full} (using the handle): {e}")
    return handle, handle.lstrip("@")


def lookup_tiktok(link):
    """TikTok's public oEmbed (no API key): the poster's @handle and display name."""
    url = "https://www.tiktok.com/oembed?url=" + urllib.parse.quote(link, safe="")
    req = urllib.request.Request(url, headers={"User-Agent": "soloraidarchive-leaderboard"})
    with urllib.request.urlopen(req, timeout=15) as r:
        j = json.load(r)
    h = j.get("author_unique_id") or (re.search(r"/@([^/?#]+)", j.get("author_url", "")) or [None, ""])[1]
    if not h:
        raise ValueError("no author in TikTok's answer")
    handle = "@" + urllib.parse.unquote(h).lstrip("@")
    return handle, j.get("author_name", "") or handle.lstrip("@")


def lookup_youtube(vid):
    url = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote("https://www.youtube.com/watch?v=" + vid, safe="")
    req = urllib.request.Request(url, headers={"User-Agent": "soloraidarchive-leaderboard"})
    with urllib.request.urlopen(req, timeout=15) as r:
        j = json.load(r)
    m = re.search(r"/(@[^/?#]+)", j.get("author_url", ""))
    handle = urllib.parse.unquote(m.group(1)) if m else j.get("author_url", "")
    return handle, j.get("author_name", "") or handle.lstrip("@")


def main():
    offline = "--offline" in sys.argv
    known = {}
    if AUTHORS.exists():
        for r in csv.DictReader(open(AUTHORS, encoding="utf-8")):
            known[r["Link"]] = (r["Player"], r["Name"])
    by_video = {youtube_id(l): v for l, v in known.items() if youtube_id(l)}

    # "Author: ..." in a run's Notes, by link - read first, so every run with that link gets it
    noted = {}
    for f, _ in ARCHIVES:
        rows = list(csv.reader(open(ROOT / f, encoding="utf-8-sig")))
        h = rows[0]
        if "Link" not in h or "Notes" not in h:
            continue
        il, inote = h.index("Link"), h.index("Notes")
        for r in rows[1:]:
            if len(r) > inote and len(r) > il and r[il].strip():
                na = note_author(r[inote])
                if na:
                    noted.setdefault(r[il].strip(), na)

    runs, looked, failed = [], 0, 0
    for f, arch in ARCHIVES:
        rows = list(csv.reader(open(ROOT / f, encoding="utf-8-sig")))
        h = rows[0]
        i = {k: h.index(k) for k in ["Boss Name", "Star", "Weather", "FM", "CM", "Link"]}   # FM / CM: the first pair is the boss's
        iae = next(j for j, k in enumerate(h) if "dventure" in k)
        inote = h.index("Notes") if "Notes" in h else None
        for r in rows[1:]:
            if len(r) <= i["Link"] or not r[i["Link"]].strip():
                continue
            link = r[i["Link"]].strip()
            na = note_author(r[inote]) if inote is not None and len(r) > inote else None
            na = na or noted.get(link)   # another run with the same link may carry the note
            if na:   # the Notes name the author: that, whatever the link (a name already set for that player stays)
                old = known.get(link)
                known[link] = old if old and old[0].lower() == na[0].lower() else na
            elif link not in known:
                vid, xh, th = youtube_id(link), x_handle(link), tiktok_handle(link)
                if xh:
                    known[link] = (xh, xh.lstrip("@"))
                elif th:   # the handle is in the link; the display name from TikTok when it answers
                    name = th.lstrip("@")
                    if not offline:
                        try:
                            h2, n2 = lookup_tiktok(link); looked += 1
                            if h2.lower() == th.lower() and n2:
                                name = n2
                        except Exception as e:
                            print(f"  TikTok name lookup failed for {link} (using the handle): {e}")
                    known[link] = (th, name)
                elif tiktok_short(link) and not offline:
                    try:
                        known[link] = lookup_tiktok_short(link); looked += 1
                    except Exception as e:   # tried again on the next run
                        failed += 1; print(f"  lookup failed for {link}: {e}")
                elif vid and vid in by_video:
                    known[link] = by_video[vid]
                elif vid and not offline:
                    try:
                        known[link] = by_video[vid] = lookup_youtube(vid); looked += 1
                        time.sleep(0.2)
                    except Exception as e:   # tried again on the next run
                        failed += 1; print(f"  lookup failed for {link}: {e}")
            mv = " / ".join(x for x in [r[i["FM"]].strip(), r[i["CM"]].strip()] if x) or "Any"
            run = " | ".join([r[i["Boss Name"]].strip(), r[i["Weather"]].strip() or "Extreme", ae_of(r[iae]), mv])
            runs.append({"Star": star_of(r[i["Star"]]), "Run": run, "Player": known.get(link, ("", ""))[0], "Link": link, "Archive": arch})

    with open(AUTHORS, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh); w.writerow(["Link", "Player", "Name"])
        for l, (p, n) in sorted(known.items(), key=lambda x: (x[1][0].lower(), x[0])):
            w.writerow([l, p, n])
    with open(RUNS, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["Star", "Run", "Player", "Link", "Archive"]); w.writeheader(); w.writerows(runs)
    print(f"{len(runs)} VOD runs, {sum(1 for r in runs if r['Player'])} with a player; {looked} new YouTube / TikTok lookups, {failed} failed.")


if __name__ == "__main__":
    main()
