import { useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import {
  parseManualBpmInput,
  parseManualKeyInput,
  parseManualPositionInput,
  parseManualRecordInput,
  parseManualSideInput,
} from '../core/trackEdit';
import type { ManualEdit } from '../core/trackEdit';
import type { Library, Track } from '../core/types';
import { releaseKey } from '../core/vinyl';

/** What a vinyl track carries beyond key and BPM, written out for the line under the title. */
export function vinylSummary(track: Track): string {
  const parts: string[] = [];
  if (track.vinyl?.side) parts.push(`side ${track.vinyl.side}`);
  if (track.vinyl?.position) parts.push(`position ${track.vinyl.position}`);
  const name = track.vinyl?.record ?? track.album;
  if (name && releaseKey(track) !== null) parts.push(`on ${name}`);
  return parts.join(', ');
}

/** Quick manual entry for a track's key, BPM, or place on a record: keyboard first, saves on blur
 * or Enter, and never touches a field the DJ did not fill in. */
export function ManualEntry(props: {
  track: Track;
  notation: KeyNotation;
  /** Names of records already in the library, offered as suggestions so two tracks can share one. */
  records: string[];
  onSave: (edit: ManualEdit) => void;
}): JSX.Element {
  const [keyText, setKeyText] = useState('');
  const [bpmText, setBpmText] = useState('');
  const [sideText, setSideText] = useState('');
  const [positionText, setPositionText] = useState('');
  const [recordText, setRecordText] = useState('');
  const [keyError, setKeyError] = useState(false);
  const [bpmError, setBpmError] = useState(false);
  const [vinylError, setVinylError] = useState('');

  const saveKey = (): void => {
    if (keyText.trim() === '') return;
    const key = parseManualKeyInput(keyText);
    if (!key) {
      setKeyError(true);
      return;
    }
    setKeyError(false);
    props.onSave({ key });
    setKeyText('');
  };
  const saveBpm = (): void => {
    if (bpmText.trim() === '') return;
    const bpm = parseManualBpmInput(bpmText);
    if (bpm === null) {
      setBpmError(true);
      return;
    }
    setBpmError(false);
    props.onSave({ bpm });
    setBpmText('');
  };
  const saveSide = (): void => {
    if (sideText.trim() === '') return;
    const side = parseManualSideInput(sideText);
    if (side === null) {
      setVinylError('A side is one or two letters: A, B, or AA on a double.');
      return;
    }
    setVinylError('');
    props.onSave({ vinyl: { side } });
    setSideText('');
  };
  const savePosition = (): void => {
    if (positionText.trim() === '') return;
    const position = parseManualPositionInput(positionText);
    if (position === null) {
      setVinylError('A position is the track number on that side, for example 2.');
      return;
    }
    setVinylError('');
    props.onSave({ vinyl: { position } });
    setPositionText('');
  };
  const saveRecord = (): void => {
    if (recordText.trim() === '') return;
    const record = parseManualRecordInput(recordText);
    if (record === null) {
      setVinylError('That record name is too long. Keep it under 120 characters.');
      return;
    }
    setVinylError('');
    props.onSave({ vinyl: { record } });
    setRecordText('');
  };

  return (
    <form
      class="filters manual-entry"
      onSubmit={(e) => {
        e.preventDefault();
        saveKey();
        saveBpm();
        saveSide();
        savePosition();
        saveRecord();
      }}
    >
      <label class="filter-field">
        Enter or correct key
        <input
          type="text"
          aria-label="Enter or correct the key"
          placeholder={props.track.key ? formatKey(props.track.key, props.notation) : 'e.g. 8A'}
          value={keyText}
          onInput={(e) => {
            setKeyText(e.currentTarget.value);
            setKeyError(false);
          }}
          onBlur={saveKey}
        />
      </label>
      <label class="filter-field">
        Enter or correct BPM
        <input
          type="text"
          inputMode="decimal"
          class="num-input"
          aria-label="Enter or correct the BPM"
          placeholder={props.track.bpm !== undefined ? String(props.track.bpm) : 'e.g. 128'}
          value={bpmText}
          onInput={(e) => {
            setBpmText(e.currentTarget.value);
            setBpmError(false);
          }}
          onBlur={saveBpm}
        />
      </label>
      <label class="filter-field">
        Side
        <input
          type="text"
          class="num-input"
          aria-label="Side of the record"
          placeholder={props.track.vinyl?.side ?? 'e.g. A'}
          value={sideText}
          onInput={(e) => {
            setSideText(e.currentTarget.value);
            setVinylError('');
          }}
          onBlur={saveSide}
        />
      </label>
      <label class="filter-field">
        Position
        <input
          type="text"
          inputMode="numeric"
          class="num-input"
          aria-label="Position on that side"
          placeholder={props.track.vinyl?.position ?? 'e.g. 2'}
          value={positionText}
          onInput={(e) => {
            setPositionText(e.currentTarget.value);
            setVinylError('');
          }}
          onBlur={savePosition}
        />
      </label>
      <label class="filter-field">
        Record
        <input
          type="text"
          aria-label="Record this track is on"
          list="manual-records"
          placeholder={props.track.vinyl?.record ?? (releaseKey(props.track) !== null ? props.track.album : undefined) ?? 'e.g. Blue Lines'}
          value={recordText}
          onInput={(e) => {
            setRecordText(e.currentTarget.value);
            setVinylError('');
          }}
          onBlur={saveRecord}
        />
        <datalist id="manual-records">
          {props.records.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      <button type="submit">Save</button>
      {vinylError !== '' && (
        <p class="muted" role="alert">
          {vinylError}
        </p>
      )}
      {keyError && (
        <p class="muted" role="alert">
          Not a key we recognise. Try 8A, Am or A minor.
        </p>
      )}
      {bpmError && (
        <p class="muted" role="alert">
          Not a plausible BPM. Enter a number between 20 and 400.
        </p>
      )}
    </form>
  );
}

/** Every record already named in this library, so a track can be put on one of them by name. */
export function recordNames(library: Library): string[] {
  return [
    ...new Set(
      library.tracks
        .map((t) => (releaseKey(t) !== null ? (t.vinyl?.record ?? t.album) : undefined))
        .filter((name): name is string => !!name),
    ),
  ].sort((a, b) => a.localeCompare(b));
}
