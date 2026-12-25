import { useCallback } from 'react';
import { close, useUi, type Overlay } from '../state/ui';
import { OverlayKey } from '../ui/Sheet';
import { Apple } from './Apple';
import { Backups } from './Backups';
import { Categories } from './Categories';
import { Checkup } from './Checkup';
import { Help } from './Help';
import { Missed } from './Missed';
import { Move } from './Move';
import { NotesSheet } from './NotesSheet';
import { PlaceEditor } from './PlaceEditor';
import { Queue } from './Queue';
import { ReminderEditor } from './ReminderEditor';
import { Sync } from './Sync';
import { TimerEditor } from './TimerEditor';
import { Trash } from './Trash';

const SIMPLE = { apple: Apple, backups: Backups, categories: Categories, checkup: Checkup, help: Help, missed: Missed, move: Move, queue: Queue, sync: Sync, trash: Trash };

function One({ o, under }: { o: Overlay; under: boolean }) {
  const onClose = useCallback(() => close(o.key), [o.key]);
  const rest = { onClose, under };
  switch (o.kind) {
    case 'reminder': return <ReminderEditor draft={o.draft} base={o.base} isNew={o.isNew} start={o.start} {...rest} />;
    case 'timer': return <TimerEditor draft={o.draft} base={o.base} isNew={o.isNew} {...rest} />;
    case 'place': return <PlaceEditor draft={o.draft} base={o.base} isNew={o.isNew} then={o.then} {...rest} />;
    case 'notes': return <NotesSheet id={o.id} of={o.of} {...rest} />;
    default: {
      const Page = SIMPLE[o.kind];
      return <Page {...rest} />;
    }
  }
}
/** Whatever is open, in order. Lower ones stay alive, so a half-written reminder survives a trip to Places. */
export function Overlays() {
  const list = useUi((u) => u.overlays);
  return <>{list.map((o, i) => <OverlayKey key={o.key} value={o.key}><One o={o} under={i < list.length - 1} /></OverlayKey>)}</>;
}
