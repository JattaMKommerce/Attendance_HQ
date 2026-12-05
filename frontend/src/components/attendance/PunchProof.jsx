import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, MapPin, RefreshCw, X, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { employeePortalApi } from '../../services/employeePortalApi';
import './PunchProof.css';

/**
 * Selfie + GPS proof for a punch. Usage:
 *   const { capturePunchProof, punchProofModal } = usePunchProof();
 *   const proof = await capturePunchProof('in');   // throws { cancelled: true } if the user closes it
 *   await employeePortalApi.checkIn({ source: 'mobile', ...proof });
 *   ...render {punchProofModal}
 */
let policyCache = null;
async function loadPolicy() {
  if (policyCache && Date.now() - policyCache.at < 5 * 60 * 1000) return policyCache.value;
  try {
    const res = await employeePortalApi.getPunchPolicy();
    policyCache = { at: Date.now(), value: res.data?.data || { selfie_required: true, location_required: true } };
  } catch {
    policyCache = { at: Date.now(), value: { selfie_required: true, location_required: true } };
  }
  return policyCache.value;
}

function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This device cannot share its location.')); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(pos.coords),
      (err) => reject(new Error(err.code === 1
        ? 'Location permission is off. Allow location for this app in your phone settings, then try again.'
        : 'Could not get your location. Turn on GPS / Location and try again.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }
    );
  });
}

function PunchProofModal({ type, onDone, onCancel }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [policy, setPolicy] = useState(null);
  const [now, setNow] = useState(new Date());
  const [selfie, setSelfie] = useState('');
  const [camError, setCamError] = useState('');
  const [camReady, setCamReady] = useState(false);
  const [coords, setCoords] = useState(null);
  const [locError, setLocError] = useState('');
  const [locating, setLocating] = useState(true);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setCamReady(false);
  };

  const startCamera = useCallback(async () => {
    setCamError('');
    stopCamera();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCamReady(true);
    } catch (err) {
      setCamError(err?.name === 'NotAllowedError'
        ? 'Camera permission is off. Allow the camera for this app, then tap Try again.'
        : 'Could not open the front camera. Close other apps using the camera and try again.');
    }
  }, []);

  const locate = useCallback(async () => {
    setLocating(true);
    setLocError('');
    try { setCoords(await getPosition()); } catch (err) { setLocError(err.message); }
    setLocating(false);
  }, []);

  useEffect(() => {
    loadPolicy().then(setPolicy);
    startCamera();
    locate();
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => { clearInterval(t); stopCamera(); };
  }, [startCamera, locate]);

  const snap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const size = Math.min(video.videoWidth, video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    // Centre square crop, mirrored like the preview.
    ctx.translate(480, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, (video.videoWidth - size) / 2, (video.videoHeight - size) / 2, size, size, 0, 0, 480, 480);
    setSelfie(canvas.toDataURL('image/jpeg', 0.72));
    stopCamera();
  };

  const retake = () => { setSelfie(''); startCamera(); };

  const needSelfie = policy?.selfie_required !== false;
  const needLocation = policy?.location_required !== false;
  const ready = policy && (!needSelfie || selfie) && (!needLocation || coords);

  const submit = () => onDone({
    selfie: selfie || undefined,
    location_lat: coords?.latitude,
    location_lng: coords?.longitude,
    location_accuracy: coords?.accuracy
  });

  const verb = type === 'out' ? 'Punch out' : 'Punch in';

  return (
    <div className="pp-backdrop" role="dialog" aria-modal="true" aria-label={verb}>
      <div className="pp-sheet">
        <div className="pp-head">
          <div>
            <h3>{verb}</h3>
            <p>{now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })} · {now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
          </div>
          <button type="button" className="pp-close" onClick={onCancel} aria-label="Close"><X size={20} /></button>
        </div>

        <div className="pp-camera">
          {selfie ? (
            <img src={selfie} alt="Your selfie" />
          ) : (
            <video ref={videoRef} playsInline muted autoPlay />
          )}
          {!selfie && !camReady && !camError && <div className="pp-overlay"><Loader2 className="pp-spin" size={26} /> Opening camera…</div>}
          {camError && !selfie && (
            <div className="pp-overlay pp-overlay-error">
              <AlertTriangle size={24} />
              <span>{camError}</span>
              <button type="button" onClick={startCamera}><RefreshCw size={14} /> Try again</button>
            </div>
          )}
          {!selfie && camReady && <div className="pp-face-guide" />}
        </div>

        <div className="pp-actions-row">
          {selfie ? (
            <button type="button" className="pp-secondary" onClick={retake}><RefreshCw size={15} /> Retake</button>
          ) : (
            <button type="button" className="pp-shutter" onClick={snap} disabled={!camReady}>
              <Camera size={18} /> Take selfie
            </button>
          )}
        </div>

        <div className={`pp-status ${coords ? 'ok' : locError ? 'bad' : ''}`}>
          <MapPin size={16} />
          {coords && <span>Location captured (±{Math.round(coords.accuracy)} m)</span>}
          {locating && !coords && <span>Getting your location…</span>}
          {!locating && locError && <span>{locError}</span>}
          {!locating && (locError || coords) && (
            <button type="button" onClick={locate}><RefreshCw size={13} /> {coords ? 'Refresh' : 'Retry'}</button>
          )}
        </div>

        <button type="button" className="pp-confirm" disabled={!ready} onClick={submit}>
          <CheckCircle2 size={18} /> {verb} now
        </button>
        {policy && !ready && (
          <p className="pp-note">
            {needSelfie && !selfie ? 'Take a selfie' : ''}{needSelfie && !selfie && needLocation && !coords ? ' and allow ' : needLocation && !coords ? 'Allow ' : ''}{needLocation && !coords ? 'location' : ''} to continue. Your photo and location are only seen by HR.
          </p>
        )}
      </div>
    </div>
  );
}

export function usePunchProof() {
  const [request, setRequest] = useState(null);
  const capturePunchProof = useCallback((type = 'in') => new Promise((resolve, reject) => {
    setRequest({ type, resolve, reject });
  }), []);
  const punchProofModal = request ? (
    <PunchProofModal
      type={request.type}
      onDone={(proof) => { request.resolve(proof); setRequest(null); }}
      onCancel={() => { request.reject(Object.assign(new Error('Punch cancelled'), { cancelled: true })); setRequest(null); }}
    />
  ) : null;
  return { capturePunchProof, punchProofModal };
}
