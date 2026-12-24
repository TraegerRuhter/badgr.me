import { useState } from 'react';
import { View } from 'react-native';
import { words } from '@alarmed/core';
import { useSettings } from '../state/store';
import { open } from '../state/ui';
import { Key } from '../ui/kit';
import { Rule } from '../ui/parts';
import { Sheet } from '../ui/Sheet';
import { T } from '../ui/theme';

const WEB = process.env.EXPO_OS === 'web';

export function Help({ onClose, under }: { onClose: () => void; under: boolean }) {
  const w = words(useSettings());
  const [at, setAt] = useState<string | null>(null);
  const item = (id: string, title: string, hint: string, text: string[]) => (
    <Rule key={id} label={title} value={hint} open={at === id} onToggle={() => setAt(at === id ? null : id)}>
      {text.map((p, i) => <T key={i}>{p}</T>)}
    </Rule>
  );
  return (
    <Sheet title="Help" onClose={onClose} under={under} short>
      <T ink="quiet">The short version: tell badgr.me something and when. It rings, and it keeps at it until you deal with it.</T>
      <View style={{ marginTop: 8 }}>
        {item('type', 'Just type it', 'It reads times', ['“Trash Tuesday 7pm every week” fills in the rest. So does “call mom tomorrow noon badgr every 5 min”, “pills every day at 8am and 8pm”, “gym mon wed fri 7am”, “dentist Dec 28 9:30 1 day before”.', 'Put # before a category and ! for how much it matters, up to three. It shows what it understood before you save. If it’s wrong, tap “Just the words”.'])}
        {item('tape', 'The tape', 'Time, to scale', ['The strip along the top is the hours ahead, and the badger’s stripe is now. Tall marks are alarms, the short ones after them are badgrs, and slanted lines are quiet hours. Scratches on the left are what you’ve let go by. Touch a mark to go to it.', 'When you set a time, slide the hours under the pointer. What follows on the right is what you’d be in for.'])}
        {item('row', 'Rows', 'Tap, swipe, hold', ['Tap one to move it, snooze it, edit it. Swipe right when it’s done and left for the rest. Hold to pick several at once.', 'The scratches count the badgrs so far.'])}
        {item('nag', w.nag, 'It keeps ringing', ['After the alarm it rings again every few minutes until you’re done, or until it has said it enough times. Each of those is a badgr. Snoozing starts the count over.', 'Set how often for everything in Settings, or for one reminder in its own page.'])}
        {item('rounds', w.rounds, 'Several times a day', ['For pills, water, stretching. It starts at the time you set and comes round every so often: all day, so many times, or for so long.'])}
        {item('heads', w.headsUp, 'A warning first', ['A quieter alert before the real one: ten minutes to leave, a day to buy a card.'])}
        {item('snooze', w.snooze, 'Later, not never', ['One of the usual lengths, or Pick, and slide the hours to any time you like.', 'It moves only this ring. A daily 9:00 is still 9:00 tomorrow.'])}
        {item('places', 'Places', 'When you get there', [WEB ? 'In a browser this works while the page is open. The phone app does it in your pocket.' : 'Your phone watches the circle even with badgr.me closed, if location is set to Always. It can watch twenty places.', 'Circles under 100 metres get missed. 150 is a good size.'])}
        {item('timers', 'Timers', 'And queues', ['Tap a number to start one right now. A queue runs steps one after another, for workouts and recipes. Counting up is for “days since”.'])}
        {item('keys', 'Keyboard', 'On a computer', ['N new, / search, 1 to 4 to change page, ? for this, Esc to close, Ctrl or Cmd Z to undo.'])}
        {item('private', 'Who can see this', 'Nobody', ['Everything lives on this device. If you sync, it’s locked with your passphrase before it leaves, and the server can’t open it.', 'Searching for an address asks OpenStreetMap or Apple. The AI voice, if you turn it on, sends that one title to the server you gave it. That’s all of it.'])}
      </View>
      <Key label="Will it ring? Check-up" icon="heart" onPress={() => open({ kind: 'checkup' })} style={{ marginTop: 18 }} />
    </Sheet>
  );
}
