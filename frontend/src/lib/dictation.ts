import { Platform } from 'react-native';
import type { ExpoSpeechRecognitionErrorCode } from 'expo-speech-recognition';

import { speechRecognition } from './speech-recognition-module';

export const dictationFailed = '음성을 입력하지 못했어요. 다시 시도해주세요.';
const noSpeech = '인식한 음성이 없어요. 다시 말해주세요.';
const microphoneDenied = '음성을 입력하려면 마이크와 음성 인식 권한을 허용해주세요.';

export function isDictationAvailable() {
  try {
    return speechRecognition?.isRecognitionAvailable() ?? false;
  } catch {
    return false;
  }
}

export function appendDictation(value: string, transcript: string, maxLength?: number) {
  const text = transcript.trim();
  if (!text) return value;
  const separator = value && !/\s$/u.test(value) ? ' ' : '';
  const available = maxLength === undefined ? text.length : maxLength - value.length - separator.length;
  // Keep existing text and avoid cutting a supplementary character in half.
  const addition = text.slice(0, Math.max(0, available)).replace(/[\uD800-\uDBFF]$/u, '').trimEnd();
  return addition ? value + separator + addition : value;
}

function explainError(error: ExpoSpeechRecognitionErrorCode) {
  switch (error) {
    case 'not-allowed': return microphoneDenied;
    case 'no-speech':
    case 'speech-timeout': return noSpeech;
    case 'language-not-supported': return '이 기기에서 현재 언어의 음성 입력을 지원하지 않아요.';
    case 'network': return '음성 인식에 연결하지 못했어요. 네트워크를 확인해주세요.';
    default: return dictationFailed;
  }
}

type DictationCallbacks = {
  onText: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
};
export type DictationSession = { start: () => void; stop: () => void; cancel: () => void };
let activeSession: DictationSession | null = null;

export function prepareDictation(lang: string, callbacks: DictationCallbacks): DictationSession | null {
  const recognition = speechRecognition;
  if (!recognition || activeSession) return null;
  let started = false;
  let engineReady = Platform.OS !== 'ios';
  let stopping = false;
  let cancelled = false;
  let aborted = false;
  let finished = false;
  let receivedText = false;
  let receivedError = false;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  const listeners: { remove: () => void }[] = [];

  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(endTimer);
    listeners.forEach(listener => listener.remove());
    activeSession = null;
    callbacks.onEnd();
  };
  const fail = (message: string) => {
    if (!cancelled && !receivedError) callbacks.onError(message);
    receivedError = true;
  };
  const abort = () => {
    if (!engineReady || aborted || finished) return;
    aborted = true;
    try {
      recognition.abort();
    } catch {
      fail(dictationFailed);
    }
  };
  // Ask the engine to tear down if stop or the final result is followed by silence.
  // Ownership only ends with the engine's end event, so a late event cannot land in another field.
  const waitForEnd = () => { if (!finished && !aborted) endTimer ??= setTimeout(abort, 3_000); };
  const listen = () => {
    if (finished || cancelled) return;
    try {
      listeners.push(recognition.addListener('start', () => {
        engineReady = true;
        // On iOS aborting before the native start callback can miss the task still being created.
        if (cancelled) abort();
      }));
      listeners.push(recognition.addListener('result', event => {
        if (!event.isFinal) return;
        engineReady = true;
        if (cancelled) {
          abort();
          return;
        }
        const transcript = event.results[0]?.transcript;
        if (transcript?.trim()) {
          receivedText = true;
          callbacks.onText(transcript);
        }
        waitForEnd();
      }));
      listeners.push(recognition.addListener('error', event => {
        if (event.error !== 'aborted') fail(explainError(event.error));
        waitForEnd();
      }));
      listeners.push(recognition.addListener('end', () => {
        if (!receivedText && !aborted) fail(noSpeech);
        finish();
      }));
      started = true;
      recognition.start({ lang, continuous: false, interimResults: false });
    } catch {
      fail(dictationFailed);
      finish();
    }
  };

  const session: DictationSession = {
    start() {
      if (Platform.OS === 'web') {
        listen();
        return;
      }
      void (async () => {
        try {
          const permission = await recognition.requestPermissionsAsync();
          if (finished) return;
          if (permission.granted) listen();
          else {
            fail(microphoneDenied);
            finish();
          }
        } catch {
          if (!finished) {
            fail(dictationFailed);
            finish();
          }
        }
      })();
    },
    stop() {
      if (cancelled || finished || stopping) return;
      if (!started || !engineReady) {
        session.cancel();
        return;
      }
      stopping = true;
      try {
        recognition.stop();
        if (!finished) waitForEnd();
      } catch {
        fail(dictationFailed);
        finish();
      }
    },
    cancel() {
      if (cancelled || finished) return;
      cancelled = true;
      if (!started) {
        finish();
        return;
      }
      abort();
    },
  };
  activeSession = session;
  return session;
}
