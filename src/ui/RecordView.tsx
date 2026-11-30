import { useMemo } from 'preact/hooks';
import type { JSX } from 'preact';
import { formatKey } from '../core/keys';
import type { KeyNotation } from '../core/keys';
import { groupByRelease } from '../core/vinyl';
import type { RecordGroup } from '../core/vinyl';
import type { Library } from '../core/types';
import { plural } from './format';
import { Key } from './Key';

function recordMeta(group: RecordGroup): string {
  const parts: string[] = [];
  if (group.artist) parts.push(group.artist);
  if (group.format) parts.push(group.format);
  if (group.label) parts.push(group.catalogNumber ? `${group.label} ${group.catalogNumber}` : group.label);
  else if (group.catalogNumber) parts.push(group.catalogNumber);
  if (group.year) parts.push(String(group.year));
  return parts.join(' - ');
}

function Record(props: { group: RecordGroup; notation: KeyNotation; onSelect: (id: string) => void }): JSX.Element {
  const { group } = props;
  return (
    <section class="record-group">
      <h3>{group.title}</h3>
      <p class="muted">
        {recordMeta(group)} - {group.tracks.length} {plural(group.tracks.length, 'track')}
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th class="col-side">Side</th>
              <th class="col-position">Position</th>
              <th>Title</th>
              <th>Key</th>
              <th class="num">BPM</th>
              <th class="num col-rpm">RPM</th>
            </tr>
          </thead>
          <tbody>
            {group.tracks.map((t) => (
              <tr key={t.id}>
                <td class="col-side">{t.vinyl?.side ?? ''}</td>
                <td class="col-position">{t.vinyl?.position ?? ''}</td>
                <td class="col-title ellipsis">
                  <button type="button" class="link" onClick={() => props.onSelect(t.id)}>
                    {t.title}
                  </button>
                </td>
                <td class="key">{t.key ? <Key keyCode={t.key} label={formatKey(t.key, props.notation)} /> : 'key unknown'}</td>
                <td class="num">{t.bpm ?? ''}</td>
                <td class="num col-rpm">{t.vinyl?.rpm ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function RecordView(props: { library: Library; notation: KeyNotation; onSelect: (id: string) => void }): JSX.Element {
  const groups = useMemo(() => groupByRelease(props.library.tracks), [props.library]);
  if (groups.length === 0) {
    return (
      <section class="scroll-section">
        <p class="lead">Tracks grouped by the record they belong to, with side, position and RPM.</p>
        <p class="muted">No vinyl tracks in this library. Import a Discogs collection CSV, or add vinyl fields to a track.</p>
      </section>
    );
  }
  return (
    <section class="scroll-section">
      <p class="lead">Tracks grouped by the record they belong to, with side, position and RPM.</p>
      <p class="muted">
        {groups.length} {plural(groups.length, 'record')}
      </p>
      {groups.map((group) => (
        <Record key={group.key} group={group} notation={props.notation} onSelect={props.onSelect} />
      ))}
    </section>
  );
}
