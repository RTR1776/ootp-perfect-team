#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
File OOTP Exports — double-click, file everything, then keep catching
exports as you download them.

The flow that works with OOTP's exporter (it always writes the SAME
filename into online_data, so each download overwrites the last):

  1. Double-click this. Any unfiled export it finds gets the two prompts
     (tournament, then id) and lands in Archive/Completed. If cwhit's
     sheet lists it as Missing, his copy (renamed, trimmed to his 200
     columns) also goes in UPLOAD TO CWHIT TODAY.
  2. Then it offers to KEEP WATCHING. Say yes, go back to OOTP, and
     export tournament after tournament — each file is caught and
     prompted for the moment it lands, so "which one is this?" is always
     "the one you just exported." Filing it also clears the way for the
     next download.
  3. Quit with Ctrl+C in the Terminal, or it stops by itself after 10
     quiet minutes and opens the summary in TextEdit (Archive/last-filing-report.txt).

ONE dialog per export. Each row already carries the id it would be filed
as — "Silver Slots Daily · 175 [D silverslotsdaily]" — so picking the row
IS the whole answer; there is no second prompt. Rows lead with the display
name (type "silver slots" and the list jumps there), the events you filed
most recently sit at the top under RECENT, and the ✎ row at the very top
opens the old browse-then-type-an-id path when the guess is wrong or the
event is a quick.

Where the ids come from: dailies follow the launch calendar (Mar 13 = 0,
so Sep 5's dailies are 175), weeklies and Perfect Drafts follow each
series' own counter anchored to the community dumps. Check the number
against the one in parentheses in the game's tournament title — if it is
off, take the ✎ row and type the right one.

v6 (2026-09-07) — hands-off from download to database:
  • LIKELY block: the export is fingerprinted (field size, VAL and card-year
    window, tier mix) against every series already on disk, and the best
    matches sit at the top with the best one pre-selected — for a series
    you have filed before, Enter is the whole answer.
  • Each filed export is imported into the app's database straight away
    (import:observed --series, ~1 s per file, in the background); the
    model is recalibrated against the new play once when you quit
    (pnpm model:calibrate). Nothing to run by hand.
  • `--watch` skips the opening question and starts watching immediately
    ("Watch Tourney Stats.command" is now just that).
  • On quit it also uploads art for new cards from OOTP's card cache
    (scripts/upload-card-art.mjs), once "Upload Card Art.command" has saved
    the Blob token. Without the token it skips this step and says nothing.
"""

from __future__ import annotations  # py3.9-safe

import csv
import glob
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
from datetime import date, datetime

HOME = os.path.expanduser("~")

# ----------------------------------------------------------------- config --
SCAN_DIRS = [
    os.path.join(HOME, "Downloads"),
    # OOTP's own export dialog writes here (the "Report Written to..." path)
    os.path.join(HOME, "Application Support/Out of the Park Developments/OOTP Baseball 27/online_data"),
    # "Watch Tourney Stats.command" snapshots each export it catches to
    # Inbox/Tourney Stats/grab_HHMMSS.csv. This filer never looked there, so
    # anything grabbed by the watcher was invisible - it just piled up unfiled.
    os.path.join(HOME, "Desktop/OOTP Perfect Team/Inbox/Tourney Stats"),
]
SCAN_GLOBS = [
    os.path.join(HOME, "Application Support/Out of the Park Developments/OOTP Baseball 27/saved_games/*/import_export"),
]
DEST = os.path.join(HOME, "Desktop/OOTP Perfect Team/Archive/Completed")
# cwhit gets only what his sheet lists as Missing (web/scripts/cwhit_upload.py).
CWHIT_DIR = os.path.join(HOME, "Desktop/OOTP Perfect Team/UPLOAD TO CWHIT TODAY")
MAX_AGE_DAYS = 7      # ignore stale stats CSVs (old archives live in online_data too)
POLL_SECONDS = 1.5
IDLE_QUIT_MINUTES = 10
REPO = os.path.join(HOME, "Desktop/OOTP Perfect Team")
SLOT_MAP = os.path.join(REPO, "web/scripts/slot-map.json")
DUMP_DIR = os.path.join(REPO, "Tourney Data")
WEB = os.path.join(REPO, "web")
TSX = os.path.join(WEB, "node_modules/.bin/tsx")
IMPORT_LOG = os.path.join(REPO, "Archive/import-log.txt")
FP_CACHE = os.path.join(REPO, "Archive/.fingerprints.json")
# Exports you dismissed, as path -> mtime. Without this the leftover file
# OOTP keeps in online_data greets you on every launch, and a Cancel in the
# watch loop came straight back on the next 1.5s poll.
SKIP_CACHE = os.path.join(REPO, "Archive/.skipped.json")
HELD_CACHE = os.path.join(REPO, "Archive/.held.json")   # originals copied aside by hold()
WATCH_ONLY = "--watch" in sys.argv
DAILY_EPOCH = date(2026, 3, 13)  # fallback only — see schedule() below
# ---------------------------------------------------------------------------

VARNAMES = [
    # GENERATED by "pnpm picker:sync" — do not hand-edit; a tier refresh
    # renames tournaments and the sync is what carries the new name over.
    # Last synced 2026-12-22 from the catalogue.
    ("open1920to69", "Daily 1920-69", "daily"),
    ("open1970present", "Daily 1970-Present", "daily"),
    ("cap95to101", "Daily 95-101 Cap", "daily"),
    ("bagelsschmearevcinnyc", "Daily Bagels and Schmear with EVCinNYC", "daily"),
    ("bronze1946to2025", "Daily Bronze 1946-2025", "daily"),
    ("bronzecapdaily2", "Daily Bronze Cap", "daily"),
    ("bronzeheart2", "Daily Bronze Heart", "daily"),
    ("bronzeupto1945", "Daily Bronze Up to 1945", "daily"),
    ("dankdaily", "Daily Dank", "daily"),
    ("diamonddaily", "Daily Diamond", "daily"),
    ("diamond1970to99", "Daily Diamond 1970-99", "daily"),
    ("diamondcapdaily", "Daily Diamond Cap", "daily"),
    ("diamondslotsdaily", "Daily Diamond Jumble Slots", "daily"),
    ("diamondstarspangled", "Daily Diamond Star-Spangled Negro Leagues", "daily"),
    ("diamondsforever", "Daily Diamonds are Forever", "daily"),
    ("earlybronze", "Daily Early Bronze", "daily"),
    ("earlysilver", "Daily Early Silver", "daily"),
    ("goldcapdaily", "Daily Gold Cap", "daily"),
    ("goldslotsdaily", "Daily Gold Slots", "daily"),
    ("goldstandard", "Daily Gold Standard", "daily"),
    ("goldenage", "Daily Golden Age", "daily"),
    ("goldenheart", "Daily Golden Heart", "daily"),
    ("goldfather", "Daily Goldfather II", "daily"),
    ("ironandfriends", "Daily Iron & Friends OOTP Era Slots", "daily"),
    ("iron1970present", "Daily Iron 1970-Present", "daily"),
    ("ironcapdaily", "Daily Iron Cap", "daily"),
    ("irondreamland", "Daily Iron Dreamland", "daily"),
    ("ironlunch", "Daily Iron Lunch", "daily"),
    ("ironupto1969", "Daily Iron Up to 1969", "daily"),
    ("keepingit100cap", "Daily Keepin' it 100 Cap", "daily"),
    ("latebronze", "Daily Late Bronze", "daily"),
    ("lateiron", "Daily Late Iron", "daily"),
    ("latesilver", "Daily Late Silver", "daily"),
    ("livebronzedaily", "Daily Live Bronze", "daily"),
    ("livediamonddaily", "Daily Live Diamond", "daily"),
    ("livegolddaily", "Daily Live Gold", "daily"),
    ("liveirondaily", "Daily Live Iron", "daily"),
    ("liveopendaily", "Daily Live Open", "daily"),
    ("livesilverdaily", "Daily Live Silver", "daily"),
    ("lowbronzecap", "Daily Low Bronze Cap", "daily"),
    ("lowbronzeonlydaily", "Daily Low Bronze Only", "daily"),
    ("lowdiamondonly", "Daily Low Diamond Only", "daily"),
    ("highsilverlowgoldcap", "Daily Low Gold Cap", "daily"),
    ("lowgoldonly", "Daily Low Gold Only", "daily"),
    ("lowsilveronly", "Daily Low Silver Only", "daily"),
    ("openslotsdaily", "Daily Open Slots", "daily"),
    ("roaringsilvers", "Daily Roaring Silvers", "daily"),
    ("silveranalytics", "Daily Silver Analytics Era to Live-Plus", "daily"),
    ("silvercapdaily2", "Daily Silver Cap", "daily"),
    ("silverslotsdaily", "Daily Silver Slots", "daily"),
    ("silversnapshots", "Daily Silver Snapshots", "daily"),
    ("wideopen", "Daily Wide Open", "daily"),
    ("deadballquickslots", "Deadball Quick Slots", "daily"),
    ("diamondanalyticsquick", "Diamond Analytics Era to Live-Plus Quick", "daily"),
    ("timetravelersslots", "Dr. Dynastic's Daily Time Travelers Slots", "daily"),
    ("allgold", "Daily 1970-Onward", "pddaily"),
    ("allsilver", "Daily Afternoon Around the Horn Moonshot", "pddaily"),
    ("livespeedrun", "Daily All-Diamond", "pddaily"),
    ("aroundbreakfasttable", "Daily Around the Breakfast Table", "pddaily"),
    ("aroundhornatnight", "Daily Around the Horn at Night", "pddaily"),
    ("aroundhornbeforebed", "Daily Around the Horn Before Bed", "pddaily"),
    ("dontforgetpickkids", "Daily Don't Forget to Pick up the Kids - Live", "pddaily"),
    ("scrum", "Daily High Heat in the Morning", "pddaily"),
    ("historicalprimetime", "Daily Historical Primetime", "pddaily"),
    ("hittersfirst", "Daily Hitters First", "pddaily"),
    ("honeyishrunkroster", "Daily Honey I Shrunk the Roster", "pddaily"),
    ("justorderpizzadinner", "Daily Just Order Pizza for Dinner - 100", "pddaily"),
    ("pitchersfirst", "Daily Keepin' it 100 Perfecto", "pddaily"),
    ("liveallnight", "Daily Live All Night", "pddaily"),
    ("livebreakfast", "Daily Live Breakfast", "pddaily"),
    ("mixedlunch", "Daily Midday Perfecto", "pddaily"),
    ("thiscouldvebeenemail", "Daily Modified Perfectly Bronze", "pddaily"),
    ("ootpchill", "Daily Modified Perfectly Gold", "pddaily"),
    ("meetingaboutmeetings", "Daily Modified Perfectly Iron", "pddaily"),
    ("perfectlysilver", "Daily Modified Perfectly Silver", "pddaily"),
    ("morningmixedbag", "Daily Perfecto Morning", "pddaily"),
    ("perfectoprimetime", "Daily Perfecto Primetime", "pddaily"),
    ("strugglingsleep", "Daily Struggling to Sleep - DBL", "pddaily"),
    ("laterich", "Daily Up Late with Perfecto", "pddaily"),
    ("docrockderby", "Dr. Dynastic's Doc Rock Derby - Moonshot", "pddaily"),
    ("5ldeadball", "Laptophound's Daily 5L Deadball", "pddaily"),
    ("6lpowerplay", "Laptophound's Daily 6L Power Play", "pddaily"),
    ("twiptsaturdayshowdown", "TWIPT Saturday Showdown", "pddaily"),
    ("fridaydraftaboutnothing", "Friday Draft About Nothing", "pdweekly"),
    ("fridaynightlivepd", "Friday Night Live PD", "pdweekly"),
    ("fridaywatchingclock", "Friday Watching the Clock - ATH", "pdweekly"),
    ("mondaygettingstarted", "Monday Getting it Started", "pdweekly"),
    ("mondaynighthistorylesson", "Monday Night History Lesson", "pdweekly"),
    ("mondaytrimthosesideburns", "Monday Trim Those Sideburns", "pdweekly"),
    ("saturdayaroundhornafterdar", "Saturday Around the Horn After Dark", "pdweekly"),
    ("saturdaycantsleepclownwill", "Saturday Can't Sleep Clown Will Eat Me", "pdweekly"),
    ("saturdayshrinkage", "Saturday Shrinkage", "pdweekly"),
    ("sundaymorningmarkusrevenge", "Sunday Morning Markus' Revenge", "pdweekly"),
    ("sundaypdmainevent", "Sunday PD Main Event", "pdweekly"),
    ("sundaydownladder", "Sunday Perfecto", "pdweekly"),
    ("thursdaydudewherecards", "Thursday Dude Where's My Cards?", "pdweekly"),
    ("thursdaymodifiedperfectlyiron", "Thursday Modified Perfectly Iron", "pdweekly"),
    ("thursdaynightputbooks", "Thursday Night Put it in the Books", "pdweekly"),
    ("overnightcovers", "Thursday Overnight Under the Covers - ORD", "pdweekly"),
    ("tuesdaydoublerockingchairs", "Tuesday Double Rocking Chairs", "pdweekly"),
    ("tuesdaylivelampooning", "Tuesday Live Lampooning", "pdweekly"),
    ("tuesdayeveningadrenalineru", "Tuesday Low of Lows", "pdweekly"),
    ("wednesdayaroundgold", "Wednesday Around the Gold", "pdweekly"),
    ("wednesdaywakehistory", "Wednesday Bring the High Heat", "pdweekly"),
    ("wednesdaydoublepd", "Wednesday Double Your Fun", "pdweekly"),
    ("wednesdaydiamondiron", "Wednesday Modified Perfectly Bronze", "pdweekly"),
    ("lowironweekly", "Friday Danksville", "weekly"),
    ("liveslotsweekly", "Friday Night Live Slots", "weekly"),
    ("nightmarecap", "Friday Nightmare Cap", "weekly"),
    ("goldfloorcapweekly", "Monday Now We're into the Dregs", "weekly"),
    ("bronzeweekly", "Monday Up And At Them Bronze", "weekly"),
    ("wonkyslots", "Monday Wonky Historical Slots", "weekly"),
    ("bronzerookieallstarscap", "Saturday Bronze Rookie All-Stars Heroes Cap", "weekly"),
    ("diamondvariety", "Saturday Diamond Variety", "weekly"),
    ("ironweekly", "Saturday Iron Warriors", "weekly"),
    ("nelslotsweekly", "Saturday Negro Leagues Slots", "weekly"),
    ("openweekly", "Sunday Open Main Event", "weekly"),
    ("openslotsweekly", "Sunday Open Slots", "weekly"),
    ("highironfloorgoldceilingweekly", "Sunday Silver and Gold Cap", "weekly"),
    ("c4q1", "Thursday CWhit's Say My Name Cap", "weekly"),
    ("goldweekly", "Thursday Night Gold Rush", "weekly"),
    ("silverweekly", "Thursday Splendid Silver Spectacular", "weekly"),
    ("liveweekly", "Tuesday Live", "weekly"),
    ("silverchildhoodweekly", "Tuesday Silver Childhood", "weekly"),
    ("sandlot", "Tuesday Sporer's Sandlot", "weekly"),
    ("diamondweekly", "Wednesday Ice to See You", "weekly"),
    ("deadballweekly", "Wednesday Night of the Living Deadball", "weekly"),
    ("rookiehardwareweekly", "Wednesday Rookie Hardware", "weekly"),
]

RULES = {
    # GENERATED by "pnpm picker:sync" — do not hand-edit. slug: (ratings_min,
    # ratings_max, card_year_min, card_year_max, teams) from the catalogue;
    # likely_slugs() matches an export of a never-filed series against these.
    # Last synced 2026-12-22 from the catalogue.
    "open1920to69": (40, 105, 1920, 1969, 64),
    "open1970present": (40, 105, 1970, None, 64),
    "cap95to101": (95, 101, None, None, 32),
    "bagelsschmearevcinnyc": (40, 105, None, None, 64),
    "bronze1946to2025": (None, 69, 1946, 2025, 64),
    "bronzecapdaily2": (None, 69, None, None, 64),
    "bronzeheart2": (None, 69, 1930, 1989, 128),
    "bronzeupto1945": (None, 69, 1800, 1945, 64),
    "dankdaily": (40, 49, None, None, 64),
    "diamonddaily": (40, 99, None, None, 64),
    "diamond1970to99": (None, 99, 1970, 1999, 64),
    "diamondcapdaily": (40, 99, None, None, 32),
    "diamondslotsdaily": (40, 99, None, None, 64),
    "diamondstarspangled": (None, 99, None, None, 64),
    "diamondsforever": (40, 99, None, None, 64),
    "earlybronze": (None, 69, None, None, 128),
    "earlysilver": (40, 79, None, None, 64),
    "goldcapdaily": (40, 89, None, None, 64),
    "goldslotsdaily": (40, 89, 2015, 2026, 64),
    "goldstandard": (None, 89, None, None, 64),
    "goldenage": (40, 89, 1800, 1929, 64),
    "goldenheart": (40, 89, 1930, 1989, 64),
    "goldfather": (40, 89, None, None, 128),
    "ironandfriends": (None, None, 1999, 2026, 32),
    "iron1970present": (None, 59, 1970, None, 64),
    "ironcapdaily": (40, 59, None, None, 64),
    "irondreamland": (None, 59, None, None, 64),
    "ironlunch": (None, 59, None, None, 128),
    "ironupto1969": (None, 59, 1800, 1969, 64),
    "keepingit100cap": (None, 100, None, None, 32),
    "latebronze": (40, 69, None, None, 64),
    "lateiron": (40, 59, None, None, 128),
    "latesilver": (40, 79, None, None, 128),
    "livebronzedaily": (40, 69, None, None, 128),
    "livediamonddaily": (40, 99, None, None, 64),
    "livegolddaily": (40, 89, None, None, 128),
    "liveirondaily": (None, 59, None, None, 128),
    "liveopendaily": (40, 100, None, None, 128),
    "livesilverdaily": (40, 79, None, None, 128),
    "lowbronzecap": (None, 64, None, None, 64),
    "lowbronzeonlydaily": (60, 64, None, None, 64),
    "lowdiamondonly": (90, 94, None, None, 64),
    "highsilverlowgoldcap": (40, 84, None, None, 32),
    "lowgoldonly": (80, 84, None, None, 64),
    "lowsilveronly": (70, 74, None, None, 64),
    "openslotsdaily": (None, None, None, None, 64),
    "roaringsilvers": (None, 79, 1800, 1929, 64),
    "silveranalytics": (None, 79, 2015, 2026, 64),
    "silvercapdaily2": (None, 79, None, None, 64),
    "silverslotsdaily": (40, 79, 1961, 2014, 64),
    "silversnapshots": (None, 79, None, None, 128),
    "wideopen": (40, 105, None, None, 64),
    "deadballquickslots": (None, None, 1800, 1920, 16),
    "diamondanalyticsquick": (None, 99, 2015, 2026, 16),
    "timetravelersslots": (None, None, None, None, 64),
    "allgold": (None, None, None, None, 64),
    "allsilver": (None, None, None, None, 64),
    "livespeedrun": (None, None, None, None, 32),
    "aroundbreakfasttable": (None, None, None, None, 64),
    "aroundhornatnight": (None, None, None, None, 64),
    "aroundhornbeforebed": (None, None, None, None, 64),
    "dontforgetpickkids": (None, None, None, None, 32),
    "scrum": (None, None, None, None, 64),
    "historicalprimetime": (None, None, None, None, 32),
    "hittersfirst": (None, None, None, None, 32),
    "honeyishrunkroster": (None, None, None, None, 32),
    "justorderpizzadinner": (None, None, None, None, 32),
    "pitchersfirst": (None, None, None, None, 64),
    "liveallnight": (None, None, None, None, 32),
    "livebreakfast": (None, None, None, None, 64),
    "mixedlunch": (None, None, None, None, 64),
    "thiscouldvebeenemail": (None, None, None, None, 64),
    "ootpchill": (None, None, None, None, 32),
    "meetingaboutmeetings": (None, None, None, None, 64),
    "perfectlysilver": (None, None, None, None, 32),
    "morningmixedbag": (None, None, None, None, 64),
    "perfectoprimetime": (None, None, None, None, 64),
    "strugglingsleep": (None, None, None, None, 32),
    "laterich": (None, None, None, None, 64),
    "docrockderby": (None, None, None, None, 64),
    "5ldeadball": (40, 79, None, None, 128),
    "6lpowerplay": (40, 89, None, None, 128),
    "twiptsaturdayshowdown": (None, None, None, None, 256),
    "fridaydraftaboutnothing": (None, None, None, None, 256),
    "fridaynightlivepd": (None, None, None, None, 128),
    "fridaywatchingclock": (None, None, None, None, 128),
    "mondaygettingstarted": (None, None, None, None, 256),
    "mondaynighthistorylesson": (None, None, None, None, 256),
    "mondaytrimthosesideburns": (None, None, None, None, 128),
    "saturdayaroundhornafterdar": (None, None, None, None, 128),
    "saturdaycantsleepclownwill": (None, None, None, None, 256),
    "saturdayshrinkage": (None, None, None, None, 256),
    "sundaymorningmarkusrevenge": (None, None, None, None, 128),
    "sundaypdmainevent": (None, None, None, None, 256),
    "sundaydownladder": (None, None, None, None, 256),
    "thursdaydudewherecards": (None, None, None, None, 128),
    "thursdaymodifiedperfectlyiron": (None, None, None, None, 128),
    "thursdaynightputbooks": (None, None, None, None, 256),
    "overnightcovers": (None, None, None, None, 256),
    "tuesdaydoublerockingchairs": (None, None, None, None, 128),
    "tuesdaylivelampooning": (None, None, None, None, 128),
    "tuesdayeveningadrenalineru": (None, None, None, None, 256),
    "wednesdayaroundgold": (None, None, None, None, 128),
    "wednesdaywakehistory": (None, None, None, None, 256),
    "wednesdaydoublepd": (None, None, None, None, 256),
    "wednesdaydiamondiron": (None, None, None, None, 128),
    "lowironweekly": (40, 49, None, None, 256),
    "liveslotsweekly": (40, 105, None, None, 128),
    "nightmarecap": (60, 101, None, None, 128),
    "goldfloorcapweekly": (50, 64, None, None, 128),
    "bronzeweekly": (40, 69, None, None, 256),
    "wonkyslots": (None, 99, 1940, 1979, 128),
    "bronzerookieallstarscap": (None, 69, None, None, 128),
    "diamondvariety": (40, 99, 1800, 1945, 128),
    "ironweekly": (40, 59, None, None, 256),
    "nelslotsweekly": (None, None, 1896, 1964, 128),
    "openweekly": (None, None, None, None, 256),
    "openslotsweekly": (None, None, 1970, 1999, 128),
    "highironfloorgoldceilingweekly": (70, 89, None, None, 128),
    "c4q1": (None, 94, 2015, 2026, 64),
    "goldweekly": (40, 89, None, None, 256),
    "silverweekly": (None, 79, None, None, 256),
    "liveweekly": (40, 100, None, None, 256),
    "silverchildhoodweekly": (None, 79, 1980, 1999, 128),
    "sandlot": (None, 89, 1980, None, 128),
    "diamondweekly": (90, 99, None, None, 256),
    "deadballweekly": (40, 105, 1800, 1920, 128),
    "rookiehardwareweekly": (40, 105, None, None, 128),
}

# Latest known (event id, unix start) per weekly series — from the community dumps.
WEEKLY_ANCHORS = {
    "1950tonow": (1480029, 1791381766),
    "bronzecapweekly": (1580030, 1791651744),
    "bronzerookieallstarscap": (1580040, 1797703356),
    "bronzeweekly": (1420039, 1797253614),
    "c4q1": (1870032, 1797530477),
    "c4q2": (1870009, 1783616562),
    "c4q3": (1870013, 1786035740),
    "c4q4": (1870015, 1787245339),
    "deadballweekly": (1500040, 1797472982),
    "diamondvariety": (1590040, 1797732179),
    "diamondweekly": (1490039, 1797455216),
    "goldfloorcapweekly": (1440039, 1797306558),
    "goldweekly": (1530039, 1797552454),
    "highironfloorgoldceilingweekly": (1600040, 1797778933),
    "ironweekly": (1570040, 1797689175),
    "livelowdiamondweekly": (1430016, 1783357382),
    "liveslotsweekly": (1560032, 1792800139),
    "liveweekly": (1460015, 1782842812),
    "lowironweekly": (1550039, 1797678798),
    "mishmashcap": (1520006, 1777565104),
    "nelslotsweekly": (1950029, 1797681734),
    "nightmarecap": (1540039, 1797595823),
    "openslotsweekly": (1610040, 1797793341),
    "openweekly": (1620040, 1797813421),
    "rookiehardwareweekly": (1480040, 1797433405),
    "sandlot": (1470040, 1797390174),
    "silverchildhoodweekly": (1450039, 1796738554),
    "silverweekly": (1510040, 1797509171),
    "upto1969weekly": (1450029, 1791291734),
    "wonkyslots": (1430039, 1797271353),
}


TIER_ORDER = ["Diamond", "Gold", "Silver", "Bronze", "Iron", "Open", "Live", "Cap", "Other"]

def tier_of(display_name: str) -> str:
    """Level wins when present (Diamond & Friends Slots -> Diamond); Cap/Slots
    only when no level; Live likewise; NEL and oddballs land in Other."""
    for t in ("Diamond", "Gold", "Silver", "Bronze", "Iron"):
        if t.lower() in display_name.lower():
            return t
    if "open" in display_name.lower():
        return "Open"
    if "live" in display_name.lower():
        return "Live"
    if "cap" in display_name.lower() or "slots" in display_name.lower():
        return "Cap"
    return "Other"

def grouped_items():
    """Picker rows: tier headers, then dailies, weeklies, quicks within each."""
    rows = []
    for tier in TIER_ORDER:
        block = []
        for grp in ("daily", "weekly", "quick"):
            for v, n, g in sorted(VARNAMES, key=lambda x: x[1].lower()):
                if g == grp and tier_of(n) == tier:
                    tag = {"daily": "D", "weekly": "W", "quick": "Q"}[g]
                    block.append((f"{v} — {n}  [{tag}]", v))
        if block:
            rows.append((f"────────  {tier.upper()}  ────────", None))
            rows.extend(block)
    for grp, label, tag in (("pddaily", "PERFECT DRAFT — DAILY", "PD"), ("pdweekly", "PERFECT DRAFT — WEEKLY", "PW")):
        block = [(f"{v} — {n}  [{tag}]", v) for v, n, g in sorted(VARNAMES, key=lambda x: x[1].lower()) if g == grp]
        if block:
            rows.append((f"────────  {label}  ────────", None))
            rows.extend(block)
    return rows

DRAFT_ANCHORS = {
    "5ldeadball": (2070280, 1797688400),
    "6lpowerplay": (2180281, 1797731302),
    "allgold": (2120276, 1797362567),
    "allsilver": (2110270, 1796840564),
    "aroundbreakfasttable": (2560172, 1794667967),
    "aroundhornatnight": (2600164, 1794019967),
    "aroundhornbeforebed": (2610128, 1790913158),
    "bagelsschmearevcinnyc": (2060162, 1787490879),
    "docrockderby": (2160224, 1792793622),
    "dontforgetpickkids": (2130175, 1788636162),
    "doubleespressomorning": (2040166, 1787828857),
    "eveningmixedbag": (2540152, 1787530838),
    "fridaydraftaboutnothing": (2390039, 1797611114),
    "fridaynightlivepd": (2410021, 1786155806),
    "fridaywatchingclock": (2400022, 1787342901),
    "goodorderlyevening": (2590092, 1787791118),
    "historicalprimetime": (2190269, 1796692967),
    "hittersfirst": (2580182, 1795550091),
    "honeyishrunkroster": (2150060, 1778707396),
    "justorderpizzadinner": (2170276, 1797292828),
    "laterich": (2250280, 1797661362),
    "liveallnight": (2260205, 1791181362),
    "livebreakfast": (2050190, 1789906957),
    "livespeedrun": (2200276, 1797301352),
    "meetingaboutmeetings": (2090279, 1797610968),
    "mixedlunch": (2530228, 1794073972),
    "mondaygettingstarted": (2270039, 1797265506),
    "mondaynighthistorylesson": (2290037, 1796095478),
    "mondaytrimthosesideburns": (2280022, 1786998196),
    "morningmixedbag": (2520233, 1794572566),
    "nocturnalmixedbag": (2550152, 1787539943),
    "ootpchill": (2220253, 1795332350),
    "overnightcovers": (2360039, 1797495909),
    "perfectlysilver": (2550226, 1793947608),
    "perfectoprimetime": (2540235, 1794619369),
    "pitchersfirst": (2570207, 1797700964),
    "riseshine": (2030176, 1788696159),
    "rockingchairlunch": (2100169, 1788116259),
    "saturdayaroundhornafterdar": (2620005, 1783223594),
    "saturdaycantsleepclownwill": (2420040, 1797665104),
    "saturdayshrinkage": (2430039, 1797092676),
    "scrum": (2080272, 1797002566),
    "snacktimeladder": (2120162, 1787509347),
    "strugglingsleep": (2240245, 1794635149),
    "sundaydownladder": (2460040, 1797791105),
    "sundaymorningmarkusrevenge": (2450036, 1795353811),
    "sundaypdmainevent": (2470040, 1797805492),
    "theyvegoneplaid": (2210128, 1784513257),
    "thiscouldvebeenemail": (2140272, 1797024161),
    "thursdaydudewherecards": (2370022, 1787250194),
    "thursdaymodifiedperfectlyiron": (2640012, 1797517419),
    "thursdaynightputbooks": (2380039, 1797560690),
    "thursdayovernightundercove": (2360022, 1787210663),
    "tryinglookbusy": (2110162, 1787505762),
    "tucktime": (2230164, 1787631744),
    "tuesdaydoublerockingchairs": (2300037, 1796131399),
    "tuesdayeveningadrenalineru": (2320038, 1796783081),
    "tuesdaylivelampooning": (2310035, 1794939814),
    "twiptsaturdayshowdown": (2440036, 1795307124),
    "wednesdayaroundgold": (2630008, 1795051415),
    "wednesdaydiamondiron": (2350039, 1797477800),
    "wednesdaydoublepd": (2340039, 1797452684),
    "wednesdaywakehistory": (2330039, 1797434700),
}

def osascript(script: str) -> str:
    out = subprocess.run(["osascript", "-e", script], capture_output=True, text=True)
    return out.stdout.strip()

def q(s: str) -> str:
    return s.replace("\\", "\\\\").replace(chr(34), "\\" + chr(34))

def notify(msg: str) -> None:
    subprocess.run(
        ["osascript", "-e", f'display notification "{q(msg)}" with title "File OOTP Exports"'],
        capture_output=True,
    )

def alert(msg: str, buttons=("OK",), default=None, timeout: int | None = None) -> str:
    """
    A modal. `timeout` seconds makes it dismiss itself.

    The end-of-run report used to be a plain modal with no timeout, so when a
    filing session ended unattended the summary sat on screen indefinitely and
    the NEXT run's picker opened behind it — the tool looked hung when it was
    only waiting behind its own last report. Anything the user is not standing
    in front of gets a timeout; the pickers, which exist to be answered, do not.
    """
    bl = "{" + ", ".join(f'"{b}"' for b in buttons) + "}"
    giving_up = f" giving up after {int(timeout)}" if timeout else ""
    res = osascript(
        f'display dialog "{q(msg)}" buttons {bl} default button "{default or buttons[-1]}" with title "File OOTP Exports"{giving_up}'
    )
    m = re.search(r"button returned:([^,]+)", res)
    return m.group(1).strip() if m else buttons[0]

def pick_tournament(prompt: str):
    rows = grouped_items()
    listing = "{" + ", ".join(f'"{q(label)}"' for label, _v in rows) + "}"
    default = next(label for label, v in rows if v)
    while True:
        res = osascript(
            f'choose from list {listing} with title "File OOTP Exports" '
            f'with prompt "{q(prompt)}" default items {{"{q(default)}"}}'
        )
        if not res or res == "false":
            return None
        if res.startswith("────"):
            notify("That's a section header — pick a tournament under it.")
            continue
        varname = res.split(" — ")[0].strip()
        for v, n, g in VARNAMES:
            if v == varname:
                return (v, n, g)
        return None

SEARCH_ROW = "✎   Browse the full list  /  type a different id…"
RECENT_N = 12
TAGS = {"daily": "D", "weekly": "W", "quick": "Q", "pddaily": "PD", "pdweekly": "PW"}

def recent_order() -> list:
    """Slugs ranked by how recently one was filed. You file in bursts - the
    event you want next is nearly always one you touched in the last hour."""
    newest = {}
    try:
        entries = os.listdir(DEST)
    except OSError:
        return []
    for f in entries:
        m = re.match(r"^([a-z0-9]+)_\d+\.csv$", f)
        if not m:
            continue
        try:
            t = os.path.getmtime(os.path.join(DEST, f))
        except OSError:
            continue
        if t > newest.get(m.group(1), 0):
            newest[m.group(1)] = t
    # Retired events (silverfriendsslots, ironstrikesback...) have files on disk
    # but are not in the picker any more - do not offer them as "recent".
    live = {v[0] for v in VARNAMES}
    return [v for v, _t in sorted(newest.items(), key=lambda kv: -kv[1]) if v in live]

# ---------------------------------------------------------------------------
# Fingerprints — OOTP puts nothing in the export that names the tournament,
# but a series is recognisable by its shape: the field size (row count), the
# card-value and card-year window and the tier mix hardly move from run to
# run. Every series already on disk is fingerprinted once (cached by file
# mtime), and a fresh export is ranked against them.
# ---------------------------------------------------------------------------

def fingerprint(path: str):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            head = f.readline().rstrip("\r\n").split(",")
            iv, iy, it = head.index("VAL"), head.index("CYear"), head.index("Tier")
            ipa = head.index("PA") if "PA" in head else -1
            ihr = head.index("HR") if "HR" in head else -1
            ik = head.index("SO") if "SO" in head else (head.index("K") if "K" in head else -1)
            vals, years, tiers, n = [], [], set(), 0
            pa = hr = so = 0.0
            for row in csv.reader(f):
                if len(row) <= max(iv, iy, it):
                    continue
                n += 1
                try:
                    v, y = int(row[iv]), int(row[iy])
                    if v > 0: vals.append(v)
                    if y > 0: years.append(y)
                except ValueError:
                    pass
                if row[it]:
                    tiers.add(row[it])
                # run-environment signature: the same cards hit very different
                # HR and K rates in 1919 and 2010, which is exactly what a
                # refresh changes while the card window stays put
                if ipa >= 0 and ihr >= 0 and ik >= 0:
                    try:
                        p = float(row[ipa])
                        if p > 0:
                            pa += p; hr += float(row[ihr]); so += float(row[ik])
                    except ValueError:
                        pass
        if not vals:
            return None
        return {"rows": n, "vmin": min(vals), "vmax": max(vals),
                "ymin": min(years) if years else 0, "ymax": max(years) if years else 0,
                "tiers": "/".join(sorted(tiers)),
                "hr": round(hr / pa, 4) if pa else None, "k": round(so / pa, 3) if pa else None}
    except (OSError, ValueError):
        return None

def field_of(rows: int):
    for teams, lo, hi in ((32, 500, 900), (64, 1000, 1700), (128, 2000, 3400), (256, 4000, 6800)):
        if lo <= rows + 1 <= hi:
            return teams
    return None

def disk_fingerprints() -> dict:
    """slug -> fingerprint of its newest file, cached in Archive/.fingerprints.json."""
    cache = {}
    try:
        with open(FP_CACHE, "r", encoding="utf-8") as f:
            cache = json.load(f)
    except (OSError, ValueError):
        cache = {}
    newest = {}
    try:
        for fn in os.listdir(DEST):
            m = re.match(r"^([a-z0-9]+)_(\d+)\.csv$", fn)
            if m and int(m.group(2)) >= newest.get(m.group(1), ("", -1))[1]:
                newest[m.group(1)] = (fn, int(m.group(2)))
    except OSError:
        return {}
    out, dirty = {}, False
    for slug, (fn, _run) in newest.items():
        path = os.path.join(DEST, fn)
        try:
            mt = os.path.getmtime(path)
        except OSError:
            continue
        hit = cache.get(fn)
        if not hit or hit.get("mtime") != mt:
            fp = fingerprint(path)
            if not fp:
                continue
            hit = dict(fp, mtime=mt)
            cache[fn] = hit
            dirty = True
        out[slug] = hit
    if dirty:
        try:
            os.makedirs(os.path.dirname(FP_CACHE), exist_ok=True)
            with open(FP_CACHE, "w", encoding="utf-8") as f:
                json.dump(cache, f)
        except OSError:
            pass
    return out

def rule_score(fp: dict, rule, field) -> int:
    """Score an export against a catalogue rule (ratings_min, ratings_max,
    card_year_min, card_year_max, teams). 0 unless the export's VAL and CYear
    ranges both sit inside the rule's window. A full match scores 100, plus up
    to 20 for hugging the bounds the catalogue actually sets, so a series with
    tight bounds beats one that would take any card."""
    try:
        rmin, rmax, ymin, ymax, teams = rule
    except (TypeError, ValueError):
        return 0
    if teams and field and teams in (32, 64, 128, 256) and teams != field:
        return 0
    if fp["vmin"] < (rmin or 0) or fp["vmax"] > (rmax or 999):
        return 0
    if fp["ymax"] and (fp["ymin"] < (ymin or 0) or fp["ymax"] > (ymax or 9999)):
        return 0
    score = 100
    if rmin is not None and fp["vmin"] - rmin <= 4: score += 5
    if rmax is not None and rmax - fp["vmax"] <= 2: score += 5
    if ymin is not None and fp["ymin"] - ymin <= 10: score += 5
    if ymax is not None and ymax - fp["ymax"] <= 3: score += 5
    return score

def likely_slugs(path: str, limit: int = 3) -> list:
    """The series this export most resembles, best first. Only slugs in the
    current VARNAMES are offered: files on disk match by fingerprint, and a
    current slug with no files yet (a new event) matches on its catalogue
    rules in RULES. Empty when nothing looks like it."""
    fp = fingerprint(path)
    if not fp:
        return []
    field = field_of(fp["rows"])
    live = {v[0] for v in VARNAMES}
    disk = disk_fingerprints()
    scored = []
    for slug in live:
        if slug in disk or slug not in RULES:
            continue
        sc = rule_score(fp, RULES[slug], field)
        if sc >= 60:
            scored.append((sc, slug))
    for slug, g in disk.items():
        if slug not in live:
            continue
        if field and field_of(g["rows"]) != field:
            continue
        score = 0
        if g["tiers"] == fp["tiers"]:
            score += 50
        elif set(g["tiers"].split("/")) & set(fp["tiers"].split("/")):
            score += 10
        if abs(g["vmax"] - fp["vmax"]) <= 2: score += 25
        if abs(g["vmin"] - fp["vmin"]) <= 4: score += 20
        if abs(g["ymin"] - fp["ymin"]) <= 10: score += 15
        if abs(g["ymax"] - fp["ymax"]) <= 3: score += 10
        # era check: HR/PA within 0.6 pt and K/PA within 3 pts = same environment;
        # a clear mismatch (deadball vs modern) outweighs an identical card window
        if g.get("hr") is not None and fp.get("hr") is not None:
            if abs(g["hr"] - fp["hr"]) <= 0.006 and abs(g["k"] - fp["k"]) <= 0.03:
                score += 20
            elif abs(g["hr"] - fp["hr"]) >= 0.012 or abs(g["k"] - fp["k"]) >= 0.06:
                score -= 40
        if score >= 60:
            scored.append((score, slug))
    scored.sort(key=lambda x: (-x[0], x[1]))
    return [slug for _s, slug in scored[:limit]]

# ---------------------------------------------------------------------------
# The importer — each filed tournament export goes into observed_card_stats
# right away (per-series rebuild, idempotent, ~1 s a file), serialised on one
# worker thread so two files never race on the same series. Perfect Draft
# exports are archived only (the app has no PD model yet).
# ---------------------------------------------------------------------------

_IMPORT_Q: list = []
_IMPORT_LOCK = threading.Lock()
_IMPORT_DONE = threading.Event()
_IMPORT_RESULTS: list = []   # (slug, ok, summary)

def _env_with_db() -> dict:
    env = dict(os.environ)
    try:
        with open(os.path.join(WEB, ".env.local"), "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line.startswith("DATABASE_URL="):
                    env["DATABASE_URL"] = line.split("=", 1)[1].strip().strip('"').strip("'")
    except OSError:
        pass
    return env

def _log(msg: str) -> None:
    try:
        os.makedirs(os.path.dirname(IMPORT_LOG), exist_ok=True)
        with open(IMPORT_LOG, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
    except OSError:
        pass

def _run_tsx(args: list, timeout: int = 1800):
    """Run a web/ script to the end. In its own session, writing to a file: Ctrl+C (which ends the watching) and
    closing this window used to reach the script too and kill an import halfway through staging (11-22: two 5L
    imports died "staged"). Now the import carries on and publishes; only a timeout stops it."""
    if not os.path.exists(TSX):
        return False, "tsx missing - run pnpm install in web/"
    os.makedirs(os.path.dirname(IMPORT_LOG), exist_ok=True)
    out_path = os.path.join(os.path.dirname(IMPORT_LOG), f".run-{os.getpid()}-{threading.get_ident()}.txt")
    with open(out_path, "w", encoding="utf-8") as out:
        p = subprocess.Popen([TSX] + args, cwd=WEB, env=_env_with_db(), stdout=out, stderr=subprocess.STDOUT,
                             stdin=subprocess.DEVNULL, start_new_session=True)
    try:
        rc = p.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(p.pid, signal.SIGTERM)
        except OSError:
            pass
        return False, "timed out"
    try:
        with open(out_path, encoding="utf-8", errors="replace") as f:
            text = f.read()
        os.remove(out_path)
    except OSError:
        text = ""
    tail = "\n".join(text.strip().splitlines()[-6:])
    return rc == 0, tail

def _import_worker() -> None:
    while True:
        with _IMPORT_LOCK:
            batch = sorted(set(_IMPORT_Q)); _IMPORT_Q.clear()
        if not batch:
            if _IMPORT_DONE.is_set():
                return
            time.sleep(1.0)
            continue
        ok, tail = _run_tsx(["scripts/import-observed.ts", "--series", ",".join(batch)])
        summary = next((l.strip() for l in tail.splitlines() if l.strip().startswith(tuple(f"{b}:" for b in batch))), tail.splitlines()[-1] if tail else "")
        _IMPORT_RESULTS.append((", ".join(batch), ok, summary))
        _log(f"import {' '.join(batch)}: {'ok' if ok else 'FAILED'} - {summary}")
        notify((f"Imported {', '.join(batch)}: {summary}" if ok else f"IMPORT FAILED for {', '.join(batch)} - see Archive/import-log.txt")[:200])

_WORKER = [None]

def queue_import(slug: str) -> None:
    with _IMPORT_LOCK:
        _IMPORT_Q.append(slug)
    if _WORKER[0] is None:
        _WORKER[0] = threading.Thread(target=_import_worker, daemon=True)
        _WORKER[0].start()

def finish_imports() -> str:
    """Wait for queued imports, refit the projection model, return a summary."""
    _IMPORT_DONE.set()
    if _WORKER[0] is not None:
        print("waiting for imports to finish…")
        _WORKER[0].join(timeout=900)
    if not _IMPORT_RESULTS:
        return ""
    failed = [s for s, ok, _ in _IMPORT_RESULTS if not ok]
    lines = [f"  {'✗' if not ok else '✓'} {s}: {summ}" for s, ok, summ in _IMPORT_RESULTS]
    if not failed:
        print("recalibrating the model against the new play…")
        ok, tail = _run_tsx(["scripts/model-calibrate.ts"], timeout=600)
        _log(f"model-calibrate: {'ok' if ok else 'FAILED'} - {tail.splitlines()[-1] if tail else ''}")
        lines.append(("  ✓ model recalibrated (web/src/data/model-calibration.json) - tell Claude to commit it" if ok
                      else "  ✗ model calibration failed - see Archive/import-log.txt"))
        # Every card's results against its price, in every event (the builder and the draft helper both read it).
        # After the calibration: the record is measured from the calibrated price.
        ok, tail = _run_tsx(["scripts/card-record.mts"], timeout=600)
        _log(f"card-record: {'ok' if ok else 'FAILED'} - {tail.splitlines()[-1] if tail else ''}")
        lines.append(("  ✓ card results updated (web/src/data/card-record.json) - tell Claude to commit it" if ok
                      else "  ✗ card results not updated - see Archive/import-log.txt"))
        # A rule on file that the cards teams really used break (Friday Nightmare Cap kept "No LE" from its old format).
        ok, tail = _run_tsx(["scripts/rules-check.mts"], timeout=300)
        _log(f"rules-check: {'ok' if ok else 'FAILED'}")
        stale = [l for l in (tail or "").splitlines() if l.startswith("STALE RULE?")]
        lines += [f"  ! {l} - tell Claude" for l in stale]
        if not ok:
            lines.append("  ✗ event rules not checked - see Archive/import-log.txt")
    else:
        lines.append("  refit skipped because an import failed - fix that first (re-running the filer is safe)")
    return "\n".join(lines)

def _env_has(key: str) -> bool:
    if os.environ.get(key):
        return True
    for name in (".env.blob", ".env.local"):
        try:
            with open(os.path.join(WEB, name), "r", encoding="utf-8") as f:
                if any(l.strip().startswith(key + "=") or l.strip().startswith(key + " =") for l in f):
                    return True
        except OSError:
            pass
    return False

def sync_card_art() -> str:
    """Upload art for cards the app has none for (scripts/upload-card-art.mjs).
    Runs only when a Blob token is on file (Upload Card Art.command saves one),
    so a Mac without it files exactly as before. A failure here never fails the
    filing run; it is one line in the report."""
    if not _env_has("BLOB_READ_WRITE_TOKEN"):
        return ""
    node = shutil.which("node") or next((p for p in ("/opt/homebrew/bin/node", "/usr/local/bin/node") if os.path.exists(p)), None)
    if not node:
        return "  ✗ card art skipped: node not found - run Upload Card Art.command"
    print("uploading art for new cards…")
    try:
        out = subprocess.run([node, "scripts/upload-card-art.mjs", "--quiet"], cwd=WEB, env=_env_with_db(),
                             capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        return "  ✗ card art timed out - run Upload Card Art.command"
    got = [l.strip() for l in (out.stdout + out.stderr).splitlines() if l.strip()]
    _log(f"card-art: {'ok' if out.returncode == 0 else 'FAILED'} - {got[0] if got else out.returncode}")
    head = got[0] if got else f"card art: exit {out.returncode}"
    return "\n".join([f"  {'✓' if out.returncode == 0 else '✗'} {head}"] + [f"    {l}" for l in got[1:3]])

def one_shot_rows(mtime: float, likely: list = (), fits: list = ()) -> list:
    """Rows for the single dialog. payload: None = header, "search", else
    (varname, group, guessed_id). The id rides ON the row, so one click is
    the whole answer - no second prompt for the common case."""
    by_v = {v: (v, n, g) for v, n, g in VARNAMES}

    def row(v):
        _v, n, g = by_v[v]
        gid = guess_id(v, g, mtime)
        # A date means the dumps have this exact run on record. A ~ means the
        # number was counted forward past where the dumps end — check it.
        pick = dump_run_for(v, mtime) if v in _SCHEDULE else None
        if pick and str(pick[0]) == gid:
            when = time.strftime("%a %b %-d", time.localtime(pick[1]))
            # ✓ = the only event of yours in this series still unfiled.
            sure = "✓" if pick[2] else ""
            return (f"{n}  ·  {gid}  ({when}){sure}   [{TAGS[g]} {v}]", (v, g, gid))
        mark = "" if v in _SCHEDULE else "~"
        return (f"{n}  ·  ~{gid or '?'}   [{TAGS[g]} {v}]", (v, g, gid))

    rows = [(SEARCH_ROW, "search")]
    likely = [v for v in likely if v in by_v]
    schedule()   # the queue reads the dumps' runs
    queue = grab_queue(mtime)
    # He grabs the list in order, so the first event in the queue this file could be leads, and Enter takes
    # it: many events share a field size and card window, and the top three look-alikes often miss it.
    lead = next((slug for slug, _r, _st in queue if slug in fits), None)
    if lead:
        likely = [lead] + [v for v in likely if v != lead]
    order = {}
    for i, (slug, _r, _st) in enumerate(queue):
        order.setdefault(slug, i)
    likely.sort(key=lambda v: order.get(v, len(queue)))
    if likely:
        rows.append(("──────  LIKELY (looks like these on disk)  ──────", None))
        rows.extend(row(v) for v in likely)
    if queue:
        rows.append((f"──────  STILL TO GRAB, oldest first ({len(queue)})  ──────", None))
        rows.extend((f"{time.strftime('%a %b %-d', time.localtime(st))}  ·  {by_v[v][1]}  ·  {r}   [{TAGS[by_v[v][2]]} {v}]",
                     (v, by_v[v][2], str(r))) for v, r, st in queue)
    recent = [v for v in recent_order() if v in by_v and v not in likely][:RECENT_N]
    if recent:
        rows.append(("──────  RECENT  ──────", None))
        rows.extend(row(v) for v in recent)
    rows.append(("──────  EVERYTHING A–Z  ──────", None))
    rows.extend(row(v) for v, _n, _g in sorted(VARNAMES, key=lambda x: x[1].lower()))
    return rows

def pick_one(info: str, mtime: float, likely: list = (), fits: list = ()):
    """One dialog for tournament AND id. Returns (varname, group, id) with id
    possibly "" (ask), the string "search", or None to skip the file.

    Rows lead with the DISPLAY NAME so macOS's type-to-jump actually lands -
    the old picker led with the slug but sorted by display name, which is why
    typing "silver slots" never found Silver Slots Daily in 152 rows."""
    rows = one_shot_rows(mtime, likely, fits)
    lookup = {label: payload for label, payload in rows}
    listing = "{" + ", ".join(f'"{q(label)}"' for label, _p in rows) + "}"
    default = next(label for label, pay in rows if isinstance(pay, tuple))
    prompt = (info + "\n\nPick it - the number after · is the id it will be filed as. "
              "Type the name to jump.")
    while True:
        res = osascript(
            f'choose from list {listing} with title "File OOTP Exports" '
            f'with prompt "{q(prompt)}" default items {{"{q(default)}"}}'
        )
        if not res or res == "false":
            return None
        pay = lookup.get(res.strip())
        if pay is None:
            notify("That's a section header - pick a tournament under it.")
            continue
        return pay

_SCHEDULE = {}   # slug -> (slot, last_run, last_start, period_days)
RUNS_BY_SLUG = {}     # slug -> [(run, start_unix), ...] every run the dumps have seen
ENTERED_BY_SLUG = {}  # slug -> {run, ...} the ones YOU were actually in
PT_USER = "rtr1776"
# 2026-12-07 00:00 America/Chicago (CST, UTC-6): where slots reused by the
# December refresh switch from their old event to the new one.
CUTOVER_UNIX = 1796623200
try:
    from zoneinfo import ZoneInfo
    CUTOVER_UNIX = int(datetime(2026, 12, 7, tzinfo=ZoneInfo("America/Chicago")).timestamp())
except Exception:
    pass
_LOADED = [False]

def load_schedule() -> dict:
    """slug -> the LAST RUN PT actually ran, straight off the community dumps.

    An event id is <3-digit slot><4-digit run>, so 1270170 is slot 127 run 170.
    slot-map.json says which slug owns each slot (read off OOTP's own Your
    Tournaments screen, and extended by matching dump titles), and the dump
    gives that run's real start time. From there the id for a new export is
    arithmetic, not a calendar guess: last_run + the number of runs that have
    started since. Everything here is local — no databotai, no crawl.

    Falls back silently to the old calendar guess if the files are missing."""
    sched = {}
    try:
        with open(SLOT_MAP, "r", encoding="utf-8") as f:
            raw = json.load(f)
        slot_slug = {int(k): v for k, v in raw.items() if not k.startswith("_")}
    except (OSError, ValueError):
        return sched
    # A renamed slot points at the NEW slug, but the OLD one still owns every
    # file filed before the rename — give it the same slot so back-filing an
    # older export gets that series' real run number, not the day counter.
    aliases = {}
    for slot, r in (raw.get("_cutover", {}).get("renames", {}) or {}).items():
        if r.get("old"):
            try:
                aliases[r["old"]] = int(slot)
            except ValueError:
                pass

    newest = {}
    for kind in ("tournaments", "drafts"):
        # Competitive dumps only: the Quick dumps (from 2026-10-19) sort after
        # "competitve" by name and hold only Quick/EF events.
        files = sorted(glob.glob(os.path.join(DUMP_DIR, f"pt27_{kind}_competitve_dump_*.csv")))
        if files:
            newest[kind] = files[-1]
    # Slots REUSED by a new event at the 2026-12-07 refresh: the dump lists the
    # slot's old runs and its new runs under one slot number, so split them at
    # the cutover. Runs that started before it belong to the OLD slug, the rest
    # to the new one. slot -> old slug (None when the slot had no old event).
    split = {}
    for slot, r in (raw.get("_cutover", {}).get("renames", {}) or {}).items():
        if "refresh-2026-12.json" in (r.get("note") or ""):
            try:
                split[int(slot)] = r.get("old")
            except ValueError:
                pass
    runs = {}    # slot -> list of (run, start)
    mine = {}    # slot -> {run, ...} where PT_USER is in the finish order
    for path in newest.values():
        try:
            with open(path, "r", encoding="utf-8", errors="replace") as f:
                f.readline()  # "SEP=," preamble
                for row in csv.reader(f):
                    if len(row) < 3 or not row[0].isdigit():
                        continue
                    n = int(row[0])
                    try:
                        slot, run = n // 10000, n % 10000
                        runs.setdefault(slot, []).append((run, int(row[2])))
                    except ValueError:
                        continue
                    # The dump lists the WHOLE field, so it also says which
                    # events you were in. That is the difference between "the
                    # next run of this series" and "the next run you played".
                    if any(c.strip().lower() == PT_USER for c in row[3:]):
                        mine.setdefault(slot, set()).add(run)
        except OSError:
            continue

    for slot, rs in runs.items():
        slug = slot_slug.get(slot)
        if not slug or len(rs) < 2:
            continue
        rs.sort()
        # cadence = the usual gap between consecutive runs (1 day / 7 days)
        gaps = sorted((b[1] - a[1]) / 86400.0 for a, b in zip(rs, rs[1:]) if b[0] == a[0] + 1)
        period = round(gaps[len(gaps) // 2]) if gaps else 1
        last_run, last_start = rs[-1]
        entered = mine.get(slot, set())
        if slot in split:
            old = split[slot]
            old_rs = [x for x in rs if x[1] < CUTOVER_UNIX]
            new_rs = [x for x in rs if x[1] >= CUTOVER_UNIX]
            if old and old_rs:
                RUNS_BY_SLUG[old] = old_rs
                ENTERED_BY_SLUG[old] = {r for r, _st in old_rs if r in entered}
                sched[old] = (slot, old_rs[-1][0], old_rs[-1][1], max(period, 1))
            RUNS_BY_SLUG[slug] = new_rs
            ENTERED_BY_SLUG[slug] = {r for r, _st in new_rs if r in entered}
            # The new slug counts forward from the slot's last run, whichever
            # event it was: run numbers carry on across the rename.
            sched[slug] = (slot, last_run, last_start, max(period, 1))
            continue
        RUNS_BY_SLUG[slug] = list(rs)
        ENTERED_BY_SLUG[slug] = entered
        sched[slug] = (slot, last_run, last_start, max(period, 1))
    for old, slot in aliases.items():
        if slot in split:
            continue
        for slug, hit in list(sched.items()):
            if hit[0] == slot and old not in sched:
                sched[old] = hit
                RUNS_BY_SLUG.setdefault(old, RUNS_BY_SLUG.get(slug, []))
                ENTERED_BY_SLUG.setdefault(old, ENTERED_BY_SLUG.get(slug, set()))
    return sched

def schedule() -> dict:
    if not _LOADED[0]:
        _LOADED[0] = True
        try:
            _SCHEDULE.update(load_schedule())
            load_extra_entered()
        except Exception:
            pass
    return _SCHEDULE

LAST_DAILY_ID = [None]  # sticky: back-filling a week means many same-day dailies in a row

def already_filed(slug: str) -> set:
    """Run numbers of this series already sitting in Archive/Completed."""
    out = set()
    for f in glob.glob(os.path.join(DEST, f"{slug}_*.csv")):
        m = re.match(rf"{re.escape(slug)}_(\d+)\.csv$", os.path.basename(f))
        if m:
            out.add(int(m.group(1)))
    return out

def my_runs(slug: str) -> list:
    """(run, start, filed?) for the runs of this series YOU ACTUALLY ENTERED,
    newest first.

    This is the whole point. You do not play every run of a series — 38 of 178
    Late Silvers, 8 of 161 Bronze OOTPs — so "the next run of this series" is
    not an answer, and neither is counting days on a calendar. The dump lists
    the entire field of every event, which means it also says exactly which
    ones you were in. Those are the only runs an export of yours can be."""
    runs = RUNS_BY_SLUG.get(slug) or []
    entered = ENTERED_BY_SLUG.get(slug) or set()
    filed = already_filed(slug)
    return [(r, st, r in filed) for r, st in sorted(runs, reverse=True) if r in entered]

RECENT_WINDOW_DAYS = 10

def dump_run_for(slug: str, mtime: float = None):
    """The run this export most likely IS. Returns (run, start_unix, certain?).

    Two facts narrow it: the dump says which events you entered, and you are
    exporting one you just played. So the candidates are your unfiled entered
    runs, and the answer is the newest one that finished near this file's date.

    The date window matters because you have a long tail of events you played
    and never exported — 21 unfiled Late Silvers, 41 Diamond & Friends. Without
    it the default would reach back into that tail. `certain` is True only when
    the window leaves exactly one candidate."""
    mine = my_runs(slug)
    if not mine:
        return None
    unfiled = [(r, st) for r, st, done in mine if not done]
    if not unfiled:
        return None
    if mtime is not None:
        # Still on Your Tournaments: L.J. grabs the list from the oldest up (2026-12-21), so the next one
        # is the oldest unfiled run at or after the one just filed.
        ours = [x for x in grab_queue(mtime) if x[0] == slug]
        if ours:
            return (ours[0][1], ours[0][2], len(ours) == 1)
        near = [(r, st) for r, st in unfiled if abs(mtime - st) <= RECENT_WINDOW_DAYS * 86400]
        if near:
            return (near[0][0], near[0][1], len(near) == 1)
    return (unfiled[0][0], unfiled[0][1], False)

# Your Tournaments keeps about a week: on 12-21 in the evening the oldest row was Monday 12-14, 10:25.
LIST_KEEPS_HOURS = 178
LAST_FILED_START = [None]   # start time of the event filed last this session
# Events from the game's screen that are newer than the newest dump: one "<event id> <YYYY-MM-DD>" a line.
EXTRA_ENTERED = os.path.join(REPO, "Archive/entered-since-dump.txt")

def load_extra_entered() -> None:
    """Add the runs listed in EXTRA_ENTERED to the ones the dumps say he entered."""
    try:
        with open(SLOT_MAP, "r", encoding="utf-8") as f:
            slots = json.load(f)
        with open(EXTRA_ENTERED, "r", encoding="utf-8") as f:
            lines = f.read().splitlines()
    except (OSError, ValueError):
        return
    for line in lines:
        m = re.match(r"^(\d{3})(\d{4})\s+(\d{4}-\d{2}-\d{2})\b", line)
        slug = slots.get(m.group(1)) if m else None
        if not slug:
            continue
        run = int(m.group(2))
        runs = RUNS_BY_SLUG.setdefault(slug, [])
        if run not in {r for r, _st in runs}:
            runs.append((run, int(datetime.strptime(m.group(3) + " 12:00", "%Y-%m-%d %H:%M").timestamp())))
        ENTERED_BY_SLUG.setdefault(slug, set()).add(run)

_DONE = {"key": None, "names": set()}   # the archive's file names, re-read when the folder changes

def grab_queue(mtime: float) -> list:
    """[(slug, run, start)] he entered, not filed, and still on Your Tournaments: oldest first, starting
    from the event filed last this session (the ones passed over go to the end)."""
    live = {v[0] for v in VARNAMES}
    # One read of the archive: this runs for every row of the dialog.
    try:
        stamp = os.stat(DEST).st_mtime_ns
    except OSError:
        stamp = None
    if _DONE["key"] != (DEST, stamp):
        _DONE.update(key=(DEST, stamp), names=set(os.listdir(DEST)) if stamp is not None else set())
    done = _DONE["names"]
    rows = [(slug, r, st) for slug, entered in ENTERED_BY_SLUG.items() if slug in live
            for r, st in RUNS_BY_SLUG.get(slug, [])
            if r in entered and 0 <= mtime - st <= LIST_KEEPS_HOURS * 3600 and f"{slug}_{r}.csv" not in done]
    last = LAST_FILED_START[0]
    return sorted(rows, key=lambda x: (last is not None and x[2] < last, x[2], x[0]))

def recent_runs(slug: str, n: int = 8) -> list:
    """Kept for the type-an-id dialog: the runs you entered, newest first."""
    return my_runs(slug)[:n]

def guess_id(varname: str, group: str, mtime: float) -> str:
    """The tourney id for an export that landed at `mtime`.

    Exact when the dumps know this slug: last observed run plus however many
    runs have started since. Only falls back to the calendar when they don't."""
    schedule()   # populates RUNS_BY_SLUG
    hit = _SCHEDULE.get(varname)
    if hit:
        _slot, last_run, last_start, period = hit
        # A real run the dumps recorded and nothing has claimed yet beats any
        # arithmetic on today's date.
        pick = dump_run_for(varname, mtime)
        if pick:
            return str(pick[0])
        # Nothing left unfiled on record, so this is newer than the dumps go.
        # Count forward from the last run the dumps DO have.
        elapsed = int((mtime - last_start) // (period * 86400))
        return str(max(last_run + elapsed, 0))
    if group == "daily":
        if LAST_DAILY_ID[0] is not None:
            return LAST_DAILY_ID[0]  # repeat whatever you last typed for a daily
        dt = datetime.fromtimestamp(mtime)
        n = (dt.date() - DAILY_EPOCH).days
        if dt.hour < 17:
            n -= 1  # a morning export is for yesterday's daily
        return str(max(n, 0))
    if group == "weekly" and varname in WEEKLY_ANCHORS:
        aid, astart = WEEKLY_ANCHORS[varname]
        weeks = round((mtime - 7 * 86400 - astart) / (7 * 86400))
        return str(max(aid % 1000 + weeks, 0))
    if group == "pddaily" and varname in DRAFT_ANCHORS:
        # each PD daily runs its own day counter — anchor from the dumps
        aid, astart = DRAFT_ANCHORS[varname]
        dt = datetime.fromtimestamp(mtime)
        played = dt.date() if dt.hour >= 17 else date.fromordinal(dt.date().toordinal() - 1)
        return str(max(aid % 1000 + (played - datetime.fromtimestamp(astart).date()).days, 0))
    if group == "pdweekly" and varname in DRAFT_ANCHORS:
        aid, astart = DRAFT_ANCHORS[varname]
        weeks = round((mtime - 7 * 86400 - astart) / (7 * 86400))
        return str(max(aid % 1000 + weeks, 0))
    return ""

def ask_id(varname: str, group: str, fileinfo: str, mtime: float, picked: str | None = None):
    """Returns (action, id). action in ok|back|skip. `picked`: the id on the row he chose."""
    guess = picked or guess_id(varname, group, mtime)
    # Show the runs the dumps actually recorded, with dates and whether each is
    # already filed. This is the real answer to "how would it know the number":
    # it is in the dump, so show the dump instead of asserting a guess.
    rr = recent_runs(varname)
    if rr:
        hint = ("\n\nEvents of this series YOU ENTERED (from the community dumps):\n"
                + "\n".join(f"   {r}  {time.strftime('%a %b %-d', time.localtime(st))}"
                             + ("   already filed" if done else "")
                             for r, st, done in rr)
                + "\n\nIt has to be one of these. Check the date against the game title.")
    elif guess:
        hint = ("\n\nThe dumps have no event of this series with you in it — either it is newer than"
                " the last dump you loaded, or the series is new. The number below is counted forward"
                " from the dump's end, so check it against the number in ( ) in the game title.")
    else:
        hint = "\n\nQuicks have no calendar — type the quick number from the game title."
    while True:
        res = osascript(
            f'display dialog "{q(fileinfo)}\n\nTournament: {q(varname)}\nTourney id (quick number or last 3 digits, no leading zeros):{hint}" '
            f'default answer "{guess}" buttons {{"Skip", "Back", "OK"}} default button "OK" with title "File OOTP Exports"'
        )
        if not res:
            return ("skip", None)
        m = re.search(r"button returned:([^,]+)(?:, text returned:(.*))?$", res)
        button = m.group(1).strip() if m else "Skip"
        text = (m.group(2) or "").strip() if m else ""
        if button == "Skip":
            return ("skip", None)
        if button == "Back":
            return ("back", None)
        if re.fullmatch(r"\d+", text):
            if group == "daily":
                LAST_DAILY_ID[0] = str(int(text))
            return ("ok", str(int(text)))  # int() strips leading zeros
        notify("Tourney id must be a number — try again.")

def load_skips() -> dict:
    try:
        with open(SKIP_CACHE, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}

def remember_skip(path: str, mtime: float) -> None:
    """A dismissed export stays dismissed until it is exported again.

    Keyed on mtime, so the moment OOTP rewrites that path the file is offered
    again - which is the whole point, since OOTP always writes the same
    filename and overwrites it on every export."""
    d = load_skips()
    d[path] = mtime
    try:
        os.makedirs(os.path.dirname(SKIP_CACHE), exist_ok=True)
        with open(SKIP_CACHE, "w", encoding="utf-8") as f:
            json.dump(d, f)
    except OSError:
        pass

def was_skipped(path: str, mtime: float) -> bool:
    return abs(load_skips().get(path, -1) - mtime) < 1.0

def _held() -> dict:
    try:
        with open(HELD_CACHE, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}

def remember_held(path: str, mtime: float) -> None:
    """An original whose copy was taken (see hold): neither offered again nor listed as skipped."""
    d = _held()
    d[path] = mtime
    try:
        os.makedirs(os.path.dirname(HELD_CACHE), exist_ok=True)
        with open(HELD_CACHE, "w", encoding="utf-8") as f:
            json.dump(d, f)
    except OSError:
        pass

def was_held(path: str, mtime: float) -> bool:
    return abs(_held().get(path, -1) - mtime) < 1.0

def scan_paths() -> list:
    dirs = list(SCAN_DIRS)
    for g in SCAN_GLOBS:
        dirs.extend(glob.glob(g))
    return [d for d in dirs if os.path.isdir(d)]

# A league export (PEL, HD, LD: the app's Upload page takes those) has the same columns as a tournament
# export, so it was offered for filing as one, with no tournament to pick (L.J. 11-22: "the league is named PEL
# or HD"). Any file whose name has PEL, HD or LD<n> as its own word or prefix (PEL_vL, PEL2060v_L, HD, HD 453,
# hd451_vR (1)) is one. Backstop for a league export left under OOTP's generic name: every club plays about the
# same number of games (median/max per team 0.80-0.97 on the 87 league files in git, max 55-161 games), where a
# bracket's median club goes out early (0.20-0.73 on 45 tournament exports, max 11-52 games).
_LEAGUE_NAME = re.compile(r"(?<![a-z])(pel|hd|ld\d)")

def league_by_games(path: str) -> bool:
    try:
        with open(path, "r", encoding="utf-8-sig", errors="replace") as f:
            r = csv.reader(f)
            head = [c.strip() for c in next(r)]
            if "G" not in head or "ORG" not in head:
                return False
            gi, oi = head.index("G"), head.index("ORG")
            team: dict = {}
            for row in r:
                if len(row) <= max(gi, oi):
                    continue
                org = row[oi].strip()
                if not org or org == "-":
                    continue
                try:
                    g = int(float(row[gi] or 0))
                except ValueError:
                    continue
                team[org] = max(team.get(org, 0), g)
    except (OSError, StopIteration):
        return False
    if len(team) < 10:
        return False
    games = sorted(team.values())
    top, mid = games[-1], games[len(games) // 2]
    return top >= 54 and mid >= 0.78 * top

def is_league_export(path: str) -> bool:
    return bool(_LEAGUE_NAME.search(os.path.basename(path).lower())) or league_by_games(path)

def not_an_export(path: str) -> str | None:
    """None for a tournament SORTABLE STATS export; otherwise why the file is passed over. The watcher prints
    the reason (11-23: L.J.'s 5L and 6L exports never reached the archive, and nothing said why).

    A roster export also begins "POS," — OOTP's roster view is POS,#,Name,Inf,Age,NAT,… and has no stats and
    no ORG column at all. One slipped through as openweekly_25.csv: 26 rows, zero teams, and it went to the
    DCFC queue looking like a tournament. The stats view is the one with ORG and the counting columns."""
    if _LEAGUE_NAME.search(os.path.basename(path).lower()):
        return "a league export (PEL, HD or LD in its name) - upload those on the app's Upload page"
    if league_by_games(path):
        return "a league export (every club played about the same number of games) - upload those on the app's Upload page"
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            head = f.readline()
    except OSError as e:
        return f"unreadable ({e})"
    if not (head.startswith("POS,") or head.startswith("POS;")):
        return "not a player stats export"
    cols = {c.strip() for c in re.split(r"[,;]", head)}
    missing = [c for c in ("ORG", "PA", "BF") if c not in cols]
    return f"not the sortable stats view (no {', '.join(missing)} column)" if missing else None

def looks_like_export(path: str) -> bool:
    return not_an_export(path) is None

def settled(path: str) -> bool:
    try:
        a = os.path.getsize(path); time.sleep(0.4); b = os.path.getsize(path)
        return a == b and a > 0
    except OSError:
        return False

def fresh(m: float) -> bool:
    return m >= time.time() - MAX_AGE_DAYS * 86400

def find_exports() -> list:
    found = []
    for d in scan_paths():
        for p in glob.glob(os.path.join(d, "*.csv")):
            if looks_like_export(p):
                try:
                    m = os.path.getmtime(p)
                    if fresh(m) and not was_skipped(p, m) and not was_held(p, m):
                        found.append((m, p))
                except OSError:
                    pass
    found.sort()
    return found

def skipped_exports() -> list:
    """Exports from the last week sitting on disk that a dialog skipped (Cancel, Skip, Just Watch), oldest first."""
    found = []
    for d in scan_paths():
        for p in glob.glob(os.path.join(d, "*.csv")):
            try:
                m = os.path.getmtime(p)
            except OSError:
                continue
            if fresh(m) and was_skipped(p, m) and not was_held(p, m) and looks_like_export(p):
                found.append((m, p))
    found.sort()
    return found

def short(path: str) -> str:
    p = path.replace(HOME, "~")
    p = re.sub(r"~/Application Support/.*/saved_games/[0-9a-f]*([0-9a-f]{4})\.pt/import_export", r"OOTP game …\1", p)
    return p.replace("~/Application Support/Out of the Park Developments/OOTP Baseball 27/online_data", "OOTP online_data")

def has_games(path: str) -> bool:
    """True when at least one row has a batting/pitching G (games) value.

    OOTP can write a stats export whose FIELDING columns are filled (G_2,
    IP_1, ZR...) but whose batting and pitching columns are all blank or
    zero: G empty, PA and IP 0 (5 files on 10-18, 37 on 11-05). Filed and
    imported, those count each team as a real one with no plate appearances
    or innings, which skews each series' staff weights, and the importer has
    no batting or pitching to read from them. So they are stopped here."""
    try:
        with open(path, "r", encoding="utf-8-sig", errors="replace") as f:
            r = csv.reader(f)
            head = [c.strip() for c in next(r)]
            if "G" not in head:
                return True
            gi = head.index("G")
            for row in r:
                if gi < len(row) and row[gi].strip() not in ("", "-"):
                    return True
    except (OSError, StopIteration):
        return False
    return False

HOLD_DIR = os.path.join(REPO, "Inbox/Tourney Stats")

def hold(p: str, mt: float) -> str:
    """Copy an export out of OOTP's folder before anything is asked about it, and file the copy.

    OOTP writes every export to the same file. An export made while a dialog was open overwrote the one being
    filed: the dialog then moved the newer export under the older one's name, and the older one was gone. The
    copy keeps OOTP's time, and the original is remembered as handled until OOTP writes it again."""
    if os.path.abspath(os.path.dirname(p)) == os.path.abspath(HOLD_DIR):
        return p
    try:
        os.makedirs(HOLD_DIR, exist_ok=True)
        held = os.path.join(HOLD_DIR, time.strftime("held_%Y%m%d_%H%M%S", time.localtime(mt)) + f"_{int(mt * 1000) % 1000:03d}.csv")
        shutil.copy2(p, held)
    except OSError as e:
        print(f"  (couldn't copy {os.path.basename(p)} aside: {e}; filing it in place)")
        return p
    remember_held(p, mt)
    return held

def file_one(mt: float, p: str, label: str, filed: list) -> str:
    """Prompt for and file a single export. Returns ok|skip."""
    if not has_games(p):
        print(f"NO BATTING/PITCHING STATS in {os.path.basename(p)} - not filed")
        alert(f"{os.path.basename(p)} has fielding stats but no batting or pitching stats: G is blank and PA and IP are 0 on every row.\n\n"
              "Nothing was filed. Export this tournament again from OOTP and check the batting and pitching columns come through.",
              ("OK",), "OK", timeout=120)
        remember_skip(p, mt)
        return "skip"
    fits = likely_slugs(p, limit=len(VARNAMES))
    likely = fits[:3]
    info = (f"{label}:  {os.path.basename(p)}\n"
            f"from {short(os.path.dirname(p))}\n"
            f"exported {time.strftime('%a %b %d, %H:%M', time.localtime(mt))}"
            + (f"\nlooks like: {', '.join(likely)}" if likely else "\nlooks like nothing filed before - pick from the list"))
    while True:
        choice = pick_one(info, mt, likely, fits)
        if choice is None:
            print(f"skipped {os.path.basename(p)}")
            remember_skip(p, mt)
            return "skip"
        if choice == "search":
            picked = pick_tournament(info + "\n\nWhich tournament is this? (type to jump, Cancel to go back)")
            if picked is None:
                continue
            varname, _n, group = picked
            tid = None
        else:
            varname, group, tid = choice
        # ALWAYS CONFIRM THE NUMBER.
        #
        # Clicking a row used to accept the id printed on it, with no way back:
        # the only route to typing one was the search row, so a wrong guess was
        # unfixable without renaming the file afterwards. The guess is worth
        # pre-filling and nothing more - it IS a guess. ask_id opens with it in
        # the box and the runs you actually entered listed underneath, so Enter
        # takes it and two keystrokes replace it.
        action, tid = ask_id(varname, group, info, mt, tid)
        if action == "back":
            continue
        if action == "skip":
            print(f"skipped {os.path.basename(p)}")
            remember_skip(p, mt)
            return "skip"
        name = f"{varname}_{tid}.csv"
        dest = os.path.join(DEST, name)
        if os.path.exists(dest):
            r = alert(f"{name} already exists in Archive/Completed.", ("Skip", "Replace"), "Skip")
            if r != "Replace":
                print(f"collision, kept old: {name}")
                remember_skip(p, mt)
                return "skip"
        os.replace(p, dest)
        filed.append(name)
        start = next((st for r, st in RUNS_BY_SLUG.get(varname, []) if str(r) == tid), None)
        if start:
            LAST_FILED_START[0] = start
        print(f"✓ filed {name}" + ("" if group.startswith("pd") else "  " + for_cwhit(dest, name)))
        notify(f"Filed {name}")
        # Perfect Drafts too (2026-11-22). They were filed and never imported, so no draft reached the app
        # after the 11-05 full import and the 6L/5L study had nothing new. cwhit still gets no drafts.
        queue_import(varname)
        return "ok"

def cwhit_status() -> dict | None:
    """cwhit's sheet as {his filename: status}, read once; None if there is no sheet."""
    global _CWHIT
    if _CWHIT is None:
        try:
            sys.path.insert(0, os.path.join(REPO, "web/scripts"))
            import cwhit_upload as cu
            sheet = cu.find_sheet(REPO)
            _CWHIT = (cu, cu.read_sheet(sheet) if sheet else None)
        except Exception as e:  # never let cwhit's sheet stop the filing
            print(f"(cwhit sheet not read: {e})")
            _CWHIT = (None, None)
    return _CWHIT

_CWHIT = None

def for_cwhit(path: str, name: str) -> str:
    """Put cwhit's copy in UPLOAD TO CWHIT TODAY if his sheet lists it as Missing."""
    cu, status = cwhit_status()
    if cu is None or status is None:
        return "(no cwhit sheet found - run Make cwhit Upload Folder.command later)"
    his = cu.his_name(name)
    st = status.get(his or "")
    if st != "Missing":
        return f"(cwhit: {his} is {st.lower() if st else 'not on his sheet'}, not needed)"
    os.makedirs(CWHIT_DIR, exist_ok=True)
    ok, detail = cu.write_for_cwhit(path, os.path.join(CWHIT_DIR, his))
    return f"→ cwhit needs it: {his}" if ok else f"(cwhit needs {his}, but not sent: {detail})"

DRAFT_CATCHUP = os.path.join(REPO, "Archive/.draft-imports-v2")

def catch_up_drafts() -> None:
    """Once: re-import 5L Deadball with its run dates.
    v1 (11-22/23) imported all 15 Perfect Draft series filed since 11-05 (batches 937 and 938, checked in the DB),
    but with the old importer, which dated runs from the tournaments dump only. Draft runs are in the drafts dump,
    so 5L's runs before its 10-19 format change (1907 to 1916) stayed in 5ldeadball. Re-imported with dates, they
    move to 5ldeadball-pre20261019. No other draft series has a format date."""
    if os.path.exists(DRAFT_CATCHUP):
        return
    slugs = [s for s in ("5ldeadball",) if any(f.startswith(s + "_") and f.endswith(".csv") for f in os.listdir(DEST))]
    if not slugs:
        return
    print("\nRe-importing 5L Deadball with its run dates (one time).")
    print("Leave this window open; it takes a minute or two.")
    failed = []
    for slug in slugs:
        print(f"  {slug}…", end=" ", flush=True)
        try:
            ok, tail = _run_tsx(["scripts/import-observed.ts", "--series", slug])
        except KeyboardInterrupt:
            print("stopped. The import already running finishes on its own; the rest run next time.\n")
            return
        line = next((l.strip() for l in tail.splitlines() if "published" in l or "FAILED" in l), tail.splitlines()[-1] if tail else "")
        print(("done: " if ok else "FAILED: ") + line)
        _log(f"draft catch-up {slug}: {'ok' if ok else 'FAILED'} - {line}")
        if not ok:
            failed.append(slug)
    if failed:
        print(f"  {len(failed)} failed ({', '.join(failed)}): see Archive/import-log.txt. The filer will try them again next time.\n")
        return
    with open(DRAFT_CATCHUP, "w") as f:
        f.write(time.strftime("%Y-%m-%d %H:%M") + "\n")
    print("  5L re-imported.\n")

def main() -> None:
    os.makedirs(DEST, exist_ok=True)
    filed: list = []
    catch_up_drafts()

    # WATCH FIRST. The picker should appear because you just hit download, not
    # because the script started. OOTP leaves its last export sitting in
    # online_data forever, so opening with a prompt for it meant a dialog was
    # always up before you had exported anything - which is exactly backwards.
    # Anything already on disk is offered as a single yes/no, defaulting to no.
    exports = find_exports()
    skipped = skipped_exports()
    if skipped:
        print(f"{len(skipped)} export(s) from the last {MAX_AGE_DAYS} days were skipped earlier and won't be offered again:")
        for mt, p in skipped[-8:]:
            print(f"  {time.strftime('%a %b %-d %H:%M', time.localtime(mt))}  {short(p)}")
        print("  Export the tournament again from OOTP to file it.\n")
    if exports and not WATCH_ONLY:
        older = alert(
            f"{len(exports)} export(s) are already sitting unfiled:\n"
            + "\n".join("  " + os.path.basename(p) + "   " + time.strftime("%a %H:%M", time.localtime(mt))
                        for mt, p in exports[:6])
            + ("\n  …" if len(exports) > 6 else "")
            + "\n\nFile those now, or skip straight to watching for your next export?",
            ("File Them Now", "Just Watch"), "Just Watch")
        if older == "File Them Now":
            for i, (mt, p) in enumerate(exports, 1):
                file_one(mt, hold(p, mt), f"File {i} of {len(exports)}", filed)
        else:
            for mt, p in exports:
                remember_skip(p, mt)
            print(f"left {len(exports)} older export(s) unfiled — they will not be offered again until re-exported")

    print(f"Watching… export from OOTP now. Ctrl+C here to finish (auto-quits after {IDLE_QUIT_MINUTES} idle minutes).")
    notify("Watching — export from OOTP now.")
    seen = {}
    for d in scan_paths():
        for p in glob.glob(os.path.join(d, "*.csv")):
            try:
                seen[p] = os.path.getmtime(p)
            except OSError:
                pass
    last_activity = time.time()
    passed_over = {}   # path -> mtime already explained, so each reason prints once per export
    try:
        while time.time() - last_activity < IDLE_QUIT_MINUTES * 60:
            time.sleep(POLL_SECONDS)
            for d in scan_paths():
                for p in glob.glob(os.path.join(d, "*.csv")):
                    try:
                        m = os.path.getmtime(p)
                    except OSError:
                        continue
                    if p in seen and seen[p] >= m:
                        continue
                    # Do NOT mark it seen until it is actually usable. OOTP is
                    # usually still writing on the first poll, and recording the
                    # mtime here made the next pass skip it as "already seen" -
                    # the export was dropped and never prompted for.
                    if not fresh(m) or not settled(p):
                        continue
                    why = not_an_export(p)
                    if why:
                        if passed_over.get(p) != m:
                            passed_over[p] = m
                            print(f"  not filed: {os.path.basename(p)} ({time.strftime('%H:%M', time.localtime(m))}) is {why}")
                        continue
                    seen[p] = m
                    held = hold(p, m)
                    seen[held] = m
                    file_one(m, held, "New export", filed)
                    last_activity = time.time()
    except KeyboardInterrupt:
        pass
    lines = "\n".join("  " + n for n in filed) if filed else "  (none)"
    summary = finish_imports()
    art = sync_card_art()
    print("Done. Filed:\n" + lines + ("\nDatabase:\n" + summary if summary else "") + ("\nCard art:\n" + art if art else ""))
    # No modal. A big batch made the report dialog taller than the screen, so
    # its OK button was off the bottom edge and the dialog could not be closed.
    # The report goes to a text file opened in TextEdit instead — an ordinary
    # window that closes like any other and never blocks the next run.
    notify(f"Done — filed {len(filed)} export(s)")
    report = (time.strftime("%a %b %-d %H:%M") + f" — filed {len(filed)} export(s):\n{lines}\n\n"
              "Anything cwhit still needs is in UPLOAD TO CWHIT TODAY."
              + (f"\n\nDatabase:\n{summary}" if summary else "")
              + (f"\n\nCard art:\n{art}" if art else "") + "\n")
    path = os.path.join(REPO, "Archive/last-filing-report.txt")
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(report)
        subprocess.run(["open", "-e", path], capture_output=True)
    except OSError:
        pass

if __name__ == "__main__":
    main()
