# CampusMate: backup, restore and reset

Everything here uses fictional demo data. Run commands from the project folder, in Git Bash.

## The three commands

| Command | What it does | Safe while the server runs? |
|---|---|---|
| `npm run backup` | Makes a snapshot in `backups/` and checks the copy is healthy | Yes |
| `npm run restore -- <file>` | Replaces the database with a backup (asks you to type YES) | **No. Stop the server first** |
| `npm run reset` | **Wipes** the database and reloads the demo data | **No. Stop the server first** |

- `npm run restore` with no file lists the backups, newest first.
- Restore saves the database it replaces as `backups/pre-restore-<time>.db`, so a mistaken restore can be undone.
- The newest 20 backups are kept; older ones are deleted automatically.
- The `backups/` folder is git-ignored, so database files never reach GitHub.
- A successful backup prints `Backup verified: ... integrity ok`. If you do not see that line, the backup is not trustworthy.

## One-time setup

1. Add this line to `.gitignore`, on its own line:
   ```
   backups/
   ```
2. In `package.json`, add two lines to `"scripts"` (keep the commas right):
   ```json
   "backup": "node scripts/backup.js",
   "restore": "node scripts/restore.js"
   ```
3. New teammates can run `cp .env.example .env` and then edit `.env`.

## Practise the recovery drill once (needed for the 20 Nov checkpoint)

1. `npm run reset` gives clean demo data.
2. `npm run backup` and note the file name it prints.
3. Break something on purpose: start the server, log in as faculty and import `samples/marks_good.csv`.
4. Stop the server (`Ctrl+C`).
5. `npm run restore -- backups/<that file name>`, type `YES`.
6. Start the server again and check that the imported marks are gone.

## Demo day checklist

- [ ] Day before: `npm run reset`, `npm run backup`, and copy that backup file to a USB stick or cloud folder.
- [ ] Right before the demo: stop the server, `npm run reset`, start the server, log in as each role once.
- [ ] If anything goes wrong mid-demo: stop the server, `npm run restore -- <the backup>`, start it again.
- [ ] Keep `.env` on the demo machine. It is not in Git, so a fresh clone will not have it.
