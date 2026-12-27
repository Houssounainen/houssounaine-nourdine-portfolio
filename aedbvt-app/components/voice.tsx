"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UiIcon } from "@/components/ui-icon";
import { toast } from "@/components/toaster";
import { VOICE_MAX_SECONDS, clock, toPeaks, voiceUrl, type VoiceClip } from "@/lib/voice";

const FORMATS = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
const TICK = 100;

type Session = { recorder: MediaRecorder; stream: MediaStream; audio: AudioContext | null; timer: number; chunks: Blob[]; levels: number[]; elapsed: number };

/**
 * Bouton micro : un appui démarre l’enregistrement, la barre rouge remplace alors la zone de texte.
 * Rien ne part sans appui sur Envoyer ; la corbeille efface tout.
 */
export function VoiceComposer({ ready, disabled = false, onSend }: { ready: boolean; disabled?: boolean; onSend: (clip: VoiceClip) => Promise<boolean> }) {
  const [state, setState] = useState<"idle" | "starting" | "recording" | "sending" | "failed">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const session = useRef<Session | null>(null);
  const kept = useRef<VoiceClip | null>(null);
  const alive = useRef(true);

  const release = useCallback(() => {
    const current = session.current;
    session.current = null;
    if (!current) return;
    window.clearInterval(current.timer);
    current.stream.getTracks().forEach(track => track.stop());
    void current.audio?.close().catch(() => undefined);
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (session.current && session.current.recorder.state !== "inactive") session.current.recorder.stop();
      release();
    };
  }, [release]);

  async function start() {
    if (!ready) { toast("Les messages vocaux ne sont pas encore activés.", "info"); return; }
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) { toast("Ce navigateur ne sait pas enregistrer de vocal.", "error"); return; }
    setState("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (reason) {
      if (alive.current) setState("idle");
      toast((reason as Error)?.name === "NotAllowedError" ? "Autorisez le micro pour envoyer un vocal." : "Aucun micro n’a été trouvé.", "error");
      return;
    }
    if (!alive.current) { stream.getTracks().forEach(track => track.stop()); return; }
    const mimeType = FORMATS.find(format => MediaRecorder.isTypeSupported(format));
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };

    let audio: AudioContext | null = null;
    let read = () => 30;
    try {
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      read = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const value of data) sum += (value - 128) ** 2;
        return Math.min(100, Math.round(Math.sqrt(sum / data.length) * 2.6));
      };
    } catch { /* sans analyse du son, l’onde reste plate mais l’enregistrement marche */ }

    const current: Session = { recorder, stream, audio, chunks, levels: [], elapsed: 0, timer: 0 };
    current.timer = window.setInterval(() => {
      if (recorder.state !== "recording") return;
      current.elapsed += TICK / 1000;
      current.levels.push(read());
      setElapsed(current.elapsed);
      setLevels(current.levels.slice(-48));
      // Limite atteinte : on met en pause, le membre choisit d’envoyer ou d’effacer.
      if (current.elapsed >= VOICE_MAX_SECONDS) recorder.pause();
    }, TICK);
    session.current = current;
    recorder.start(1000);
    setElapsed(0);
    setLevels([]);
    setState("recording");
  }

  function cancel() {
    const current = session.current;
    if (current && current.recorder.state !== "inactive") current.recorder.stop();
    release();
    kept.current = null;
    setState("idle");
  }

  async function deliver(clip: VoiceClip) {
    kept.current = clip;
    setState("sending");
    const sent = await onSend(clip).catch(() => false);
    if (!alive.current) return;
    if (sent) kept.current = null;
    setState(sent ? "idle" : "failed");
  }

  async function finish() {
    const current = session.current;
    if (!current) { if (kept.current) await deliver(kept.current); return; }
    const type = current.recorder.mimeType;
    await new Promise<void>(resolve => {
      current.recorder.onstop = () => resolve();
      if (current.recorder.state === "inactive") resolve(); else current.recorder.stop();
    });
    const clip = { blob: new Blob(current.chunks, { type }), seconds: Math.max(1, Math.round(current.elapsed)), peaks: toPeaks(current.levels) };
    const tooShort = current.elapsed < 0.8;
    release();
    if (tooShort) { setState("idle"); toast("Vocal trop court : parlez au moins une seconde.", "info"); return; }
    await deliver(clip);
  }

  if (state === "idle" || state === "starting") return <button type="button" className="voice-mic" onClick={() => void start()} disabled={disabled || state === "starting"} aria-label="Enregistrer un message vocal"><UiIcon name="mic"/></button>;

  return <div className={`voice-bar is-${state}`} role="group" aria-label="Message vocal en cours">
    <button type="button" className="voice-trash" onClick={cancel} disabled={state === "sending"} aria-label="Effacer le vocal"><UiIcon name="trash"/></button>
    <span className="voice-live"><i aria-hidden="true"/><time>{clock(elapsed)}</time></span>
    <span className="voice-levels" aria-hidden="true">{levels.map((level, index) => <i key={index} style={{ height: `${Math.max(8, level)}%` }}/>)}</span>
    {state === "failed" && <small role="alert">Non envoyé</small>}
    <button type="button" className="voice-send" onClick={() => void finish()} disabled={state === "sending"} aria-label={state === "failed" ? "Renvoyer le vocal" : "Envoyer le vocal"}><UiIcon name="send"/></button>
  </div>;
}

const SPEEDS = [1, 1.5, 2];

/** Lecteur d’un vocal : lecture, avance au doigt, vitesse. Le son n’est téléchargé qu’au premier appui. */
export function VoiceMessage({ path, seconds, peaks }: { path: string; seconds: number; peaks?: number[] | null }) {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState(0);
  const [speed, setSpeed] = useState(1);
  const player = useRef<HTMLAudioElement | null>(null);
  const bars = peaks?.length ? peaks : toPeaks([]);

  useEffect(() => {
    // Un seul vocal à la fois, comme dans toutes les messageries.
    const onOther = (event: Event) => { if ((event as CustomEvent<string>).detail !== path) player.current?.pause(); };
    window.addEventListener("aedbvt:voice", onOther);
    return () => { window.removeEventListener("aedbvt:voice", onOther); player.current?.pause(); player.current = null; };
  }, [path]);

  async function load() {
    if (player.current) return player.current;
    setLoading(true);
    const url = await voiceUrl(path).catch(() => null);
    setLoading(false);
    if (!url) { toast("Ce vocal n’est plus disponible.", "error"); return null; }
    const audio = new Audio(url);
    audio.playbackRate = speed;
    audio.ontimeupdate = () => setPosition(Math.min(seconds, audio.currentTime));
    audio.onplay = () => setPlaying(true);
    audio.onpause = () => setPlaying(false);
    audio.onended = () => { setPlaying(false); setPosition(0); audio.currentTime = 0; };
    player.current = audio;
    return audio;
  }

  async function toggle() {
    const audio = await load();
    if (!audio) return;
    if (!audio.paused) { audio.pause(); return; }
    window.dispatchEvent(new CustomEvent("aedbvt:voice", { detail: path }));
    audio.currentTime = position;
    await audio.play().catch(() => toast("Lecture impossible sur cet appareil.", "error"));
  }

  function seek(value: number) {
    setPosition(value);
    if (player.current) player.current.currentTime = value;
  }

  function cycleSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (player.current) player.current.playbackRate = next;
  }

  const done = seconds ? position / seconds : 0;
  return <div className="voice-msg" onClick={event => event.stopPropagation()}>
    <button type="button" className="voice-play" onClick={() => void toggle()} disabled={loading} aria-label={playing ? "Mettre en pause" : `Écouter le vocal de ${clock(seconds)}`}><UiIcon name={playing ? "pause" : "play"}/></button>
    <span className="voice-wave">
      <span aria-hidden="true">{bars.map((peak, index) => <i key={index} className={(index + 1) / bars.length <= done ? "is-done" : undefined} style={{ height: `${peak}%` }}/>)}</span>
      <input type="range" min={0} max={seconds} step={0.1} value={position} onChange={event => seek(Number(event.target.value))} aria-label="Position dans le vocal"/>
    </span>
    {playing || position > 0
      ? <button type="button" className="voice-speed" onClick={cycleSpeed} aria-label={`Vitesse ${speed}`}>{String(speed).replace(".", ",")}×</button>
      : <time>{clock(seconds)}</time>}
  </div>;
}
