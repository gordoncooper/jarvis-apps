# Restore drill, 9 Nov 2025

Pretended godwit had burned down. Wanted the photos database and the documents share back on whimbrel from the bucket only.

Took 5 h 40, most of it waiting. Two surprises. The database dump was there but empty, zero bytes, since AUGUST. The job ran, went green, and wrote nothing because the user it logs in as had lost its rights in the upgrade. And I'd got the passphrase wrong in the envelope, a 1 for an l.

Fixed both. The job now fails if the dump is under 1 MB.

Do it again in May. (did it 17 May 2026: 3 h 05, no surprises)
