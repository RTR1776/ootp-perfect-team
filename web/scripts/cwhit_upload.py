"""
What cwhit (DCFC) still needs, and how to hand it to him. Used by
"File OOTP Exports.command" (as each export is filed) and
"Make cwhit Upload Folder.command" (the whole archive at once).

  - his sheet: the newest "DCFCStats App Data Entry" .xlsx (download it from
    his site; Downloads, Desktop, the repo and Tourney Data are searched).
    Only a row whose status is "Missing" is wanted. Read with the standard
    library, so no install is needed.
  - his filenames: <his slug>_<run>.csv. Most of our slugs are his; ALIASES
    holds the ones that differ (renames, and two weeklies whose numbering
    restarted on his side).
  - his columns: exactly CWHIT_COLUMNS, in his order (read off a cwhit-view
    export 2026-09-24). A wider export is trimmed to them; one missing any is
    refused.
  - refused too: a row with no CID or team, fewer than MIN_TEAMS teams (a
    cut-off run), or a card newer than an event's year limit.
"""
import csv, datetime, glob, os, re, zipfile
import xml.etree.ElementTree as ET

CWHIT_COLUMNS = ['POS', 'Name', 'First Name', 'Last Name', 'ORG', 'HT', 'WT', 'B', 'T', 'VAL', 'CTM', 'CFR', 'CYear', 'CEra', 'ST', 'CID', 'Tier', 'Title', 'L10', 'VAR', 'VLvl', 'BABIP', 'GAP', 'POW', 'EYE', "K's", 'BA vL', 'GAP vL', 'POW vL', 'EYE vL', 'K vL', 'BA vR', 'GAP vR', 'POW vR', 'EYE vR', 'K vR', 'BUN', 'BFH', 'BBT', 'GBT', 'FBT', 'STU', 'CON', 'PBABIP', 'HRA', 'STU vL', 'CON vL', 'PBABIP vL', 'HRA vL', 'STU vR', 'CON vR', 'PBABIP vR', 'HRA vR', 'FB', 'CH', 'CB', 'SL', 'SI', 'SP', 'CT', 'FO', 'CC', 'SC', 'KC', 'KN', 'PIT', 'G/F', 'VELO', 'Slot', 'PT', 'STM', 'HLD', 'C ABI', 'C FRM', 'C ARM', 'IF RNG', 'IF ERR', 'IF ARM', 'TDP', 'OF RNG', 'OF ERR', 'OF ARM', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'P Pot', 'C Pot', '1B Pot', '2B Pot', '3B Pot', 'SS Pot', 'LF Pot', 'CF Pot', 'RF Pot', 'SPE', 'SR', 'STE', 'RUN', 'G', 'GS', 'PA', 'AB', 'H', '1B_1', '2B_1', '3B_1', 'HR', 'RBI', 'R', 'BB', 'IBB', 'HP', 'SH', 'SF', 'CI', 'K', 'GIDP', 'RC', 'WPA', 'wRC', 'wRAA', 'WAR', 'PI/PA', 'SB', 'CS', 'wSB', 'UBR', 'G_1', 'GS_1', 'W', 'L', 'HLD_1', 'SD', 'MD', 'IP', 'BF', 'AB_1', '1B_2', '2B_2', '3B_2', 'HR_1', 'R_1', 'ER', 'BB_1', 'IBB_1', 'K_1', 'HP_1', 'SH_1', 'SF_1', 'WP', 'BK', 'CI_1', 'DP', 'GF', 'IR', 'IRS', 'pLi', 'PI', 'GB', 'FB_1', 'SB_1', 'CS_1', 'WPA_1', 'WAR_1', 'rWAR', 'SIERA', 'G_2', 'GS_2', 'TC', 'A', 'PO', 'E', 'DP_1', 'TP', 'RNG', 'ZR', 'EFF', 'SBA', 'RTO', 'IP_1', 'PB', 'CER', 'BIZ-R', 'BIZ-Rm', 'BIZ-L', 'BIZ-Lm', 'BIZ-E', 'BIZ-Em', 'BIZ-U', 'BIZ-Um', 'BIZ-Z', 'BIZ-Zm', 'FRM', 'ARM']
MIN_TEAMS = 20
UPLOAD_DIR_NAME = "UPLOAD TO CWHIT TODAY"
# The upload folder only takes his rows dated within this many days (L.J.,
# 2026-11-14: nothing over two weeks old). Undated rows (quicks) are left out.
RECENT_DAYS = 14

def _restart(new, first_run):
    return lambda run: (new, run - first_run)

def _renamed(first, new, old):
    """His filename changed from old to new at run `first`; the numbering carried on."""
    return lambda run: (new if run >= first else old, run)

# These are the names in his expected_filename column, which is what his uploader
# reads. His varname column keeps an event's older key (varname bronze10to59, file
# bronze1946to2025_286.csv), so don't take a name from there.
# our slug -> his slug, or a function of the run giving (his slug, his run).
ALIASES = {
    "allstarhardwareslots": "ashhslots",
    "bronze10to50": "bronze10to59",
    "silverfriendsslots": "silverandfriends",
    "liveplus": "liveplusdaily",
    "diamondslotsdaily": lambda run: ("diamondjumbleslots" if run >= 181 else "diamondslotsdaily", run),
    "lowgoldonly": "lowgoldonlydaily",
    "silveronlycapdaily": "silveronlycap",
    "bagelsschmearevcinnyc": "bagels",
    "lowdiamondonly": "lowdiamondonlydaily",
    # Renamed on his sheet from run 28 (09-27); earlier runs keep the old name.
    "highironfloorgoldceilingweekly": lambda run: ("silverandgoldcapweekly" if run >= 28 else "highironfloorgoldceilingweekly", run),
    # The slot became Daily Low Gold Cap on 10-01 (his run 128 on).
    "highsilverlowgoldcap": lambda run: ("lowgoldcapdaily" if run >= 128 else "highsilverlowgoldcap", run),
    # silverweekly, then silveronlyweekly for runs 27-38, then silverweekly again.
    "silverweekly": lambda run: ("silveronlyweekly" if 27 <= run <= 38 else "silverweekly", run),
    "goldfloorcapweekly": lambda run: ("dregscap" if run >= 28 else "goldfloorcapweekly", run),
    "upto1969weekly": lambda run: ("deadsilverwalking" if run >= 28 else "upto1969weekly", run),
    # His Cap Challenge numbering restarts at 0 for each edition. Our run is
    # the event id's suffix (dump 10-19: 1870014-17 CC4 08-13..09-03,
    # 1870018-21 CC5 09-10..10-01, 1870022 Say My Name 10-08), so CC4 = our
    # runs 14-17, CC5 = 18-21, CC6 (his "cwhitcap6") from 22. Fixed 10-24:
    # each start was one run early, which sent the 10-15 run as his 10-22.
    # From run 31 (12-10) his file is saymynamecap_<our run>, no restart.
    "c4q1": lambda run: (("saymynamecap", run) if run >= 31 else
                         _restart("cwhitcap6", 22)(run) if run >= 22 else _restart("c4q5", 18)(run)),
    "c4q4": _restart("c4q4", 14),
    # The December refresh. First run under his new filename, off his sheet 2026-12-29.
    "bronze1946to2025": _renamed(266, "bronze1946to2025", "bronze10to59"),
    "bronzecapdaily2": _renamed(270, "bronzecapdaily", "bronzeonlycapdaily"),
    "bronzeheart2": _renamed(253, "bronzeheart", "bronzeootp"),
    "bronzerookieallstarscap": _renamed(39, "bronzerookieASHHcap", "bronzecapweekly"),
    "bronzeupto1945": _renamed(270, "bronze1945", "bronzecuriosity"),
    "cap95to101": _renamed(267, "hdto101cap", "ashhslots"),
    "diamond1970to99": _renamed(253, "diamond1970to99", "diamondupto1969"),
    "diamondstarspangled": _renamed(90, "diamondstarNEL", "diamond1990onward"),
    "iron1970present": _renamed(269, "iron1970", "ironstrikesback"),
    "ironupto1969": _renamed(253, "ironupto1969", "ptcs2iron"),
    "keepingit100cap": _renamed(265, "keepingit100cap", "earlyyearscap"),
    "lowbronzecap": _renamed(196, "lowbronzecapdaily", "bronzeptcs3"),
    "open1920to69": _renamed(252, "open1920to69", "liveplusdaily"),
    "open1970present": _renamed(196, "open1970topresent", "late1900s"),
    "rookiehardwareweekly": _renamed(39, "rookiehardware", "1950tonow"),
    "silveranalytics": _renamed(196, "silveranaltoliveplus", "silverandfriends"),
    "silvercapdaily2": _renamed(269, "silvercapdaily", "silveronlycap"),
    "silverchildhoodweekly": _renamed(39, "silverchildhood", "deadsilverwalking"),
}
# His filename -> newest card year allowed (a check that the file is that event).
MAX_CARD_YEAR = {"deadsilverwalking": 1919}

def his_name(our_file):
    m = re.match(r"(.+)_(\d+)\.csv$", os.path.basename(our_file))
    if not m:
        return None
    slug, run = m.group(1), int(m.group(2))
    a = ALIASES.get(slug, slug)
    his, his_run = a(run) if callable(a) else (a, run)
    return f"{his}_{his_run}.csv" if his_run >= 0 else None

# --- his sheet -------------------------------------------------------------
def find_sheet(repo):
    """The newest copy of his sheet on this Mac, or None."""
    home = os.path.expanduser("~")
    dirs = [os.path.join(home, "Downloads"), os.path.join(home, "Desktop"), repo,
            os.path.join(repo, "Tourney Data"), os.path.join(repo, "Inbox")]
    hits = [h for d in dirs for h in glob.glob(os.path.join(d, "*DCFC*Data*Entry*.xlsx"))]
    return max(hits, key=os.path.getmtime) if hits else None

def _col(ref):
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group(0):
        n = n * 26 + ord(ch) - 64
    return n - 1

def read_sheet(path):
    """{expected_filename: status} over every tab that has those two columns."""
    return {fn: st for fn, (st, _) in read_sheet_rows(path).items()}

def _sheet_date(v):
    """His tourney_date cell: '11/14/26' text or an Excel day number. None if blank."""
    if not v:
        return None
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})", v.strip())
    if m:
        y = int(m.group(3))
        return datetime.date(y + 2000 if y < 100 else y, int(m.group(1)), int(m.group(2)))
    try:
        return datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(v)))
    except ValueError:
        return None

def read_sheet_rows(path):
    """{expected_filename: (status, tourney_date or None)} over every tab that has
    those columns. Quick tabs have no date until someone enters one."""
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    z = zipfile.ZipFile(path)
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", ns):
            shared.append("".join(t.text or "" for t in si.iter("{%s}t" % ns["m"])))
    out = {}
    for name in sorted(n for n in z.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n)):
        rows = []
        for row in ET.fromstring(z.read(name)).iter("{%s}row" % ns["m"]):
            vals = {}
            for c in row.findall("m:c", ns):
                v = c.find("m:v", ns)
                t = c.get("t")
                if t == "s" and v is not None:
                    vals[_col(c.get("r"))] = shared[int(v.text)]
                elif t == "inlineStr":
                    vals[_col(c.get("r"))] = "".join(x.text or "" for x in c.iter("{%s}t" % ns["m"]))
                elif v is not None:
                    vals[_col(c.get("r"))] = v.text
            rows.append(vals)
        if not rows:
            continue
        head = {v: k for k, v in rows[0].items()}
        if "expected_filename" not in head or "status" not in head:
            continue
        dcol = head.get("tourney_date")
        for r in rows[1:]:
            fn = r.get(head["expected_filename"])
            if fn:
                out[fn] = (r.get(head["status"], ""), _sheet_date(r.get(dcol)) if dcol is not None else None)
    return out

# --- one file --------------------------------------------------------------
def write_for_cwhit(src, dest):
    """Check src and write cwhit's version to dest. Returns (ok, detail)."""
    with open(src, newline="", encoding="utf-8-sig") as fh:
        r = csv.reader(fh)
        header = next(r, [])
        body = list(r)
    at = {}
    for i, h in enumerate(header):
        at.setdefault(h, i)
    missing = [c for c in CWHIT_COLUMNS if c not in at]
    if missing:
        return False, f"{len(missing)} of his columns missing ({', '.join(missing[:4])})"
    trimmed = header != CWHIT_COLUMNS
    if trimmed:
        idx = [at[c] for c in CWHIT_COLUMNS]
        body = [[x[i] if i < len(x) else "" for i in idx] for x in body]
    ix = {h: i for i, h in enumerate(CWHIT_COLUMNS)}
    if any(len(x) < len(CWHIT_COLUMNS) or not x[ix["CID"]].strip() or not x[ix["ORG"]].strip() for x in body):
        return False, "a row with no CID or team"
    teams = len({x[ix["ORG"]] for x in body})
    if teams < MIN_TEAMS:
        return False, f"only {teams} teams (a cut-off run)"
    his_slug = os.path.basename(dest).rsplit("_", 1)[0]
    cap = MAX_CARD_YEAR.get(his_slug)
    if cap:
        yrs = [int(x[ix["CYear"]]) for x in body if x[ix["CYear"]].isdigit()]
        if yrs and max(yrs) > cap:
            return False, f"has a {max(yrs)} card; {his_slug} is {cap} or earlier"
    tmp = dest + ".part"
    with open(tmp, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(CWHIT_COLUMNS)
        w.writerows(body)
    os.replace(tmp, dest)
    return True, f"{len(body)} rows, {teams} teams" + (", trimmed to his 200 columns" if trimmed else "")
