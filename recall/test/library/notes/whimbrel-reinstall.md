# Whimbrel, putting it back into use

Old laptop. Fan noise, 8 GB, screen hinge taped.

- wrote the installer to a stick, held F12 at the logo to choose it
- wifi card isn't recognised by the installer. Tether the phone by cable, finish, then add the firmware package, reboot, fine
- lid shut = goes to sleep, so: `HandleLidSwitch=ignore` in logind.conf, restart logind
- battery: stop charging at 80, the setting is in /sys/class/power_supply, lost at reboot so there's a tiny service for it
- hostname whimbrel, 192.0.2.15

Purpose: restore drills, and Pip's typing game.
