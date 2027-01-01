"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, CameraOff, CircleCheck, ScanBarcode } from "lucide-react";
import { scanBarcode } from "@/lib/actions";
import { Button, Card, Input, Select } from "@/components/ui";
import { fmtDateTime, fmtTime } from "@/lib/utils";
import type { ScanResult } from "@/types";

type ScanAlert = Extract<ScanResult, { kind: "double" | "unlisted" }>;
const cameraDecoder = {
  locateFile: (file: string, prefix: string) => file.endsWith(".wasm")
    ? new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href
    : prefix + file,
};

export function ScanControls({ shipmentId, enabled, expectedBarcode, poNo, summary }: {
  shipmentId: string; enabled: boolean; expectedBarcode?: string; poNo?: string; summary?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [okCode, setOkCode] = useState<string | null>(null);
  const [scanAlert, setScanAlert] = useState<ScanAlert | null>(null);
  const [err, setErr] = useState("");
  const [recent, setRecent] = useState<{ code: string; at: string }[]>([]);
  const [cam, setCam] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [lastRead, setLastRead] = useState("");
  const [scanning, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const busy = useRef(false);
  const last = useRef({ v: "", t: 0 });
  const unlockAudio = () => {
    try {
      audio.current ??= new AudioContext();
      if (audio.current.state === "suspended") void audio.current.resume().catch(() => {});
    } catch {}
  };

  const playSound = useCallback((kind: "success" | "double" | "unlisted") => {
    try {
      audio.current ??= new AudioContext();
      const context = audio.current;
      const pattern = kind === "success" ? [[880, 0, 0.09], [1320, 0.10, 0.14]]
        : kind === "double" ? [[420, 0, 0.18], [280, 0.23, 0.24]] : [[580, 0, 0.28]];
      const now = context.currentTime;
      for (const [frequency, delay, duration] of pattern) {
        const tone = context.createOscillator();
        const gain = context.createGain();
        const begin = now + delay;
        tone.type = kind === "double" ? "triangle" : "sine";
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0, begin);
        gain.gain.linearRampToValueAtTime(0.26, begin + 0.01);
        gain.gain.linearRampToValueAtTime(0, begin + duration);
        tone.connect(gain);
        gain.connect(context.destination);
        tone.onended = () => { tone.disconnect(); gain.disconnect(); };
        tone.start(begin);
        tone.stop(begin + duration);
      }
    } catch {}
  }, []);

  const submit = useCallback((raw: string) => {
    const code = raw.trim();
    if (!code || busy.current) return;
    setLastRead(code);
    setErr("");
    if (!enabled) return;
    busy.current = true;
    start(async () => {
      try {
        const r = await scanBarcode(shipmentId, code, expectedBarcode, poNo);
        if (r.ok) {
          router.refresh();
          setRecent((x) => [{ code: r.barcode, at: new Date().toISOString() }, ...x].slice(0, 8));
          setOkCode(r.barcode); playSound("success");
          setTimeout(() => setOkCode(null), 1200);
          busy.current = false;
        } else if (r.kind === "double" || r.kind === "unlisted") {
          router.refresh();
          setScanAlert(r); // busy tetap true sampai modal ditutup
        } else {
          router.refresh();
          setErr(r.message); busy.current = false;
        }
      } catch {
        setErr("Gagal menyimpan scan. Periksa koneksi lalu scan ulang."); busy.current = false;
      }
      inputRef.current?.focus();
    });
  }, [enabled, shipmentId, expectedBarcode, poNo, playSound, router]);

  useEffect(() => {
    if (!scanAlert) return;
    playSound(scanAlert.kind);
    const t = setInterval(() => playSound(scanAlert.kind), 850);
    return () => clearInterval(t);
  }, [scanAlert, playSound]);

  const closeAlert = () => { setScanAlert(null); busy.current = false; setTimeout(() => inputRef.current?.focus(), 50); };

  useEffect(() => {
    if (!cam) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const video = videoRef.current;
    let openingCamera = true;
    (async () => {
      try {
        if (!video || !navigator.mediaDevices?.getUserMedia) throw new Error("Kamera tidak tersedia.");
        setCameraReady(false);
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }), width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch (error) {
          if (!(error instanceof DOMException) || !["OverconstrainedError", "NotFoundError"].includes(error.name)) throw error;
          if (cancelled) return;
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
        video.srcObject = stream;
        await video.play();
        void navigator.mediaDevices.enumerateDevices().then((devices) => {
          if (!cancelled) setCameras(devices.filter((device) => device.kind === "videoinput"));
        }).catch(() => {});
        openingCamera = false;
        const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
        await prepareZXingModule({ overrides: cameraDecoder, fireImmediately: true });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Pemrosesan gambar tidak tersedia.");
        if (!cancelled) setCameraReady(true);
        async function readFrame() {
          if (cancelled || !video || !context) return;
          try {
            if (video.videoWidth && video.videoHeight && video.readyState >= 2) {
              const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
              const width = Math.max(1, Math.round(video.videoWidth * scale));
              const height = Math.max(1, Math.round(video.videoHeight * scale));
              if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
              }
              context.drawImage(video, 0, 0, width, height);
              const [result] = await readBarcodes(context.getImageData(0, 0, width, height), {
                tryHarder: true, tryRotate: true, tryInvert: true, maxNumberOfSymbols: 1, textMode: "Plain",
              });
              if (cancelled) return;
              const code = result?.isValid ? result.text : "";
              const seenAt = Date.now();
              if (code) {
                const sameBarcode = code === last.current.v;
                if (sameBarcode || !busy.current) last.current = { v: code, t: seenAt };
                if (!sameBarcode && !busy.current) submit(code);
              } else if (seenAt - last.current.t >= 900) {
                last.current = { v: "", t: 0 };
              }
            }
            if (!cancelled) timer = setTimeout(() => { void readFrame(); }, 180);
          } catch {
            if (!cancelled) {
              setErr("Barcode tidak dapat dibaca dari kamera. Coba buka kamera lagi atau gunakan Input Manual.");
              setCam(false);
            }
          }
        }
        void readFrame();
      } catch (error) {
        if (!cancelled) {
          if (!window.isSecureContext) setErr("Kamera memerlukan HTTPS atau localhost. Gunakan Input Manual pada alamat ini.");
          else if (openingCamera) {
            const reason = error instanceof DOMException ? error.name : "";
            setErr(reason === "NotAllowedError" ? "Izin kamera ditolak. Aktifkan izin pada pengaturan situs browser, atau gunakan Input Manual."
              : reason === "NotReadableError" ? "Kamera sedang digunakan aplikasi lain. Tutup aplikasi tersebut dan coba kembali."
              : "Kamera tidak dapat dibuka. Periksa perangkat kamera atau gunakan Input Manual.");
          }
          else setErr("Pembaca barcode gagal dimuat. Coba buka kamera lagi atau gunakan Input Manual.");
          setCam(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (video?.srcObject === stream && video) video.srcObject = null;
    };
  }, [cam, deviceId, submit]);

  return (
    <>
      <Card className="space-y-4 rounded-xl p-4 shadow-sm sm:p-5">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><ScanBarcode size={20} aria-hidden="true" className="text-orange-700" /> Pemindaian barcode</h2>
          {summary && <p className="mt-1 text-sm text-slate-600">{summary}</p>}
        </div>
        {!enabled && <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-sky-900">Mode uji pembaca barcode. Kamera dan input manual dapat dicoba sekarang. Hasil baru dicatat setelah packing list diimpor.</p>}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
          {cam ? <div className="relative">
            <video ref={videoRef} muted playsInline className="aspect-video w-full bg-black object-contain" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-lg border-2 border-white/70" />
          </div> : <div className="flex aspect-video flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-800 to-slate-950 px-4 text-center text-slate-300">
            <Camera size={33} className="text-slate-400" aria-hidden="true" />
            <p className="text-sm font-medium">Kamera belum diaktifkan</p>
            <p className="text-xs text-slate-400">Aktifkan untuk membaca QR dan barcode.</p>
          </div>}
        </div>
        {cam && <p role="status" className="text-xs text-slate-600">{cameraReady ? "Kamera siap. Arahkan barcode utuh ke bingkai." : "Menyiapkan kamera dan pembaca barcode…"}</p>}
        {cam && cameras.length > 1 && <div><label htmlFor="scanner-camera" className="mb-1 block text-xs font-medium text-slate-600">Perangkat kamera</label><Select id="scanner-camera" value={deviceId} onChange={event => { last.current = { v: "", t: 0 }; setDeviceId(event.target.value); }}><option value="">Kamera otomatis</option>{cameras.map((camera, index) => <option key={camera.deviceId} value={camera.deviceId}>{camera.label || `Kamera ${index + 1}`}</option>)}</Select></div>}
        <Button variant={cam ? "outline" : "primary"} onClick={() => {
          unlockAudio();
          setErr("");
          setCameraReady(false);
          setLastRead("");
          last.current = { v: "", t: 0 };
          setCam((c) => !c);
        }} className="w-full">
          {cam ? <><CameraOff size={16} />Matikan kamera</> : <><Camera size={16} />{expectedBarcode ? "Pindai Barang Ini" : "Pindai dengan kamera"}</>}
        </Button>
        <form onSubmit={(e) => {
          e.preventDefault();
          if (busy.current) return;
          unlockAudio();
          setValue("");
          submit(value);
        }} className="space-y-2">
          <label htmlFor="scan-barcode" className="block text-xs font-medium text-slate-700">Input Manual</label>
          <div className="flex gap-2">
            <Input id="scan-barcode" ref={inputRef} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Ketik atau tempel barcode" autoComplete="off" autoCapitalize="off" aria-label="Barcode" className="min-w-0 font-mono text-base" />
            <Button type="submit" disabled={scanning} className="shrink-0">{scanning ? "Menyimpan…" : "Pindai"}</Button>
          </div>
        </form>
        <p className="text-xs text-slate-600">Gunakan kamera, scanner USB/Bluetooth, atau masukkan barcode secara manual dan tekan Enter.</p>
        {lastRead && <p role="status" className="break-all rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">Kode terbaca <span className="font-mono font-medium text-slate-900">{lastRead}</span>{!enabled && <span className="mt-1 block">Belum disimpan karena packing list belum tersedia.</span>}</p>}
        {err && <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{err}</p>}
      </Card>
      {recent.length > 0 && (
        <Card className="divide-y divide-slate-100 rounded-xl shadow-sm">
          <h3 className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-navy"><CircleCheck className="text-emerald-700" size={18} aria-hidden="true" /> Pemindaian terakhir</h3>
          {recent.map((r, i) => <div key={i} className="flex justify-between px-4 py-2 text-sm"><span className="font-mono">{r.code}</span><span className="tabular-nums text-slate-500">{fmtTime(r.at)}</span></div>)}
        </Card>
      )}
      {okCode && (
          <div role="status" className="pointer-events-none fixed inset-x-0 top-1/3 z-40 mx-4 rounded-lg bg-emerald-600 px-6 py-10 text-center text-white shadow-2xl">
          <div className="text-4xl font-bold sm:text-6xl">SCAN BERHASIL</div>
          <div className="mt-2 font-mono text-lg">{okCode}</div>
        </div>
      )}
      {scanAlert?.kind === "double" && (
        <div role="alertdialog" aria-modal="true" aria-label="Double scan" className="fixed inset-0 z-50 !m-0 flex flex-col items-center justify-center gap-4 bg-red-700 p-6 text-center text-white">
          <div className="text-5xl font-extrabold sm:text-7xl">DOUBLE SCAN</div>
          <div className="font-mono text-2xl sm:text-4xl">Barcode: {scanAlert.barcode}</div>
          <div className="text-xl sm:text-2xl">Sudah discan oleh: {scanAlert.by}</div>
          <div className="text-xl sm:text-2xl">Waktu: {scanAlert.at ? fmtDateTime(scanAlert.at) : "-"}</div>
          <button onClick={closeAlert} className="mt-6 rounded-md bg-white px-10 py-4 text-lg font-semibold text-red-700">Tutup, barang tidak disimpan</button>
        </div>
      )}
      {scanAlert?.kind === "unlisted" && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="manifest-alert" className="fixed inset-0 z-50 !m-0 flex flex-col items-center justify-center gap-4 bg-orange-700 p-6 text-center text-white">
          <h2 id="manifest-alert" className="text-4xl font-extrabold sm:text-6xl">BARCODE TIDAK ADA DI DAFTAR</h2>
          <p className="max-w-full break-all font-mono text-2xl">Barcode: {scanAlert.barcode}</p>
          <p className="text-xl">{poNo !== undefined ? "PO" : "Kontainer"}: {scanAlert.containerNumber}</p>
          <button autoFocus onClick={closeAlert} className="mt-6 rounded-md bg-white px-8 py-4 font-semibold text-orange-800">Tutup, barang tidak disimpan</button>
        </div>
      )}
    </>
  );
}
