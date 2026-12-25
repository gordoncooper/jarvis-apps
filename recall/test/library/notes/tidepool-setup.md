Tidepool at the boathouse - how I set it up

Pi + pressure sensor in a pipe cable-tied to the ladder. Sends to curlew.

1. flashed the card, name = dotterel
2. agent from the install page, NOT the package, the package is a version behind
3. token goes in a file, not in the yaml. chmod 600 or it refuses to start (good)
4. pressure sensor zero: held it in air for 10 min, took the average, 1013.9, put that in as the offset
5. interval 60 s. 10 was silly, filled the queue whenever the wifi blipped

Alert at 4.9 m on the gauge = water over the lower path. That's the one people care about. Goes to the committee's phones.

Height above datum: gauge zero is 0.62 m below chart datum. Del measured it with a level and a stick, so ± a hand.

Still to do: the sensor drifts when the sun's on the pipe. Wrap it?
