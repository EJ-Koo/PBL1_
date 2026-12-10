import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { apiVerifySignup, apiResendSignup } from '@/lib/api';
import { authSession } from '@/lib/auth-session';
import { createSignupOtp } from '@/lib/signup-otp';

export function useSignupOtp() {
  const [controller] = useState(() => createSignupOtp({
    storage: AsyncStorage, verify: apiVerifySignup, resend: apiResendSignup,
    sessionRevision: authSession.getRevision,
    establish: (tokens, email) => authSession.establish({ ...tokens, email }),
  }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => {
    void controller.restore();
    const timer = setInterval(controller.tick, 1000);
    return () => { clearInterval(timer); controller.stop(); };
  }, [controller]);
  return { state, controller };
}
