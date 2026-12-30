---
name: workshop
description: Keep something running on your own machine, and let people open it from their phone or computer.
---

# Something that stays up

1. Give it a folder of its own in `/work`.
2. Run it with Docker Compose and `restart: unless-stopped`. What you only start in a terminal stops when Hermes restarts.
3. `cat /etc/workshop` says at which address and on which ports people reach this machine. Take a port that's free: `ss -ltn` lists the others.
4. Open it yourself once, then give them the link.
