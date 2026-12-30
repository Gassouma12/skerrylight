import { sound } from '../audio/audio.ts';
import { Sym, useSound } from './bits.tsx';

export function SoundControls() {
  const v = useSound();
  return (
    <div className="sound">
      <label>Music<input type="range" min={0} max={1} step={0.05} value={v.music} onChange={(e) => sound.set({ music: Number(e.target.value) })} /></label>
      <label>Effects<input type="range" min={0} max={1} step={0.05} value={v.effects} onChange={(e) => sound.set({ effects: Number(e.target.value) })} onPointerUp={() => sound.play('settlement')} /></label>
      <button type="button" className="plain" aria-pressed={v.muted} onClick={() => sound.set({ muted: !v.muted })}><Sym n={v.muted ? 'mute' : 'sound'} />{v.muted ? 'Unmute' : 'Mute all'}</button>
    </div>
  );
}
export function MuteButton() {
  const v = useSound();
  return <button type="button" className="icon" aria-label={v.muted ? 'Unmute' : 'Mute'} aria-pressed={v.muted} onClick={() => sound.set({ muted: !v.muted })}><Sym n={v.muted ? 'mute' : 'sound'} /></button>;
}
