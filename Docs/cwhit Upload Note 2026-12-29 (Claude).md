# cwhit upload: note for the Claude running on the Mac (2026-12-29)

**Job:** build `UPLOAD TO CWHIT TODAY/` in the OOTP Perfect Team folder: our exports from the last 14 days that cwhit
still lists as Missing, under his filenames. L.J. uploads them himself at app.cwhitstats.com/upload.

**State:** the script is fixed and tested on stand-in files only. It has not run on the real exports, which are only in
`Archive/Completed` on this Mac.

## Steps
1. The fix is on branch `claude/confident-gauss-x0iees`, not main. Don't run the script before getting it: the old one
   skips every event renamed in December. Check `git status` first: the Mac often has uncommitted work, so don't switch
   branches or pull over it. If `git diff HEAD -- web/scripts/cwhit_upload.py "Make cwhit Upload Folder.command"` is empty, take just these files:

       git fetch origin claude/confident-gauss-x0iees
       git checkout FETCH_HEAD -- web/scripts/cwhit_upload.py "Make cwhit Upload Folder.command" "Tourney Data/DCFCStats_App_Data_Entry 2026-12-29.xlsx"

2. The script uses the newest `*DCFC*Data*Entry*.xlsx` (by modified time) in Downloads, Desktop, the repo, Tourney Data or
   Inbox. Check that the sheet it prints is the 12-29 one or later. The live sheet is in L.J.'s Google Drive, shared with
   him: "DCFCStats App Data Entry".
3. Run `Make cwhit Upload Folder.command`. It deletes and rebuilds the upload folder, and removes the old DCFC folders
   after copying anything unique in them to the archive.
4. Compare with the list below, and tell L.J. what was held back and why (`Archive/last-cwhit-upload-report.txt`).

## Expected: 21 files, plus anything filed after 12-26 (where the import log stops)
- Iron: dankdaily_287, ironandfriends_212, ironandfriends_213, ironcapdaily_286, ironlunch_284, lateiron_283, lateiron_284, lateiron_287
- Bronze: bronzeheart_264, earlybronze_283, lowbronzecapdaily_213
- Silver, Diamond: lowsilveronly_111, diamond1970to99_259, diamonddaily_281
- Open: open1920to69_264, open1970topresent_203, open1970topresent_206
- Weeklies: bronzeweekly_40, deadballweekly_40, deadballweekly_41, ironweekly_41

The window is 14 days back from the day it runs, so 12-15 files (diamond1970to99_259, open1970topresent_203) drop out
if it runs on 12-30 or later, then the 12-16 one (deadballweekly_40) from 12-31.

## Names
Use his `expected_filename` column, not `varname`. The varname keeps an event's old key: varname `bronze10to59` wants
the file `bronze1946to2025_286.csv`. `ALIASES` in `web/scripts/cwhit_upload.py` does this. The run number is the end of the event id.

## Not in our log at all
Nothing from the last two weeks for Time Travelers, Gold Standard, Late Bronze, Wide Open, or Live Diamond, Gold and Open.
Check `Archive/Completed` for newer ones; otherwise they need fresh exports from the game.
