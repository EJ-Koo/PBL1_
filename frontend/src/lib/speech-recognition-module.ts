import { requireOptionalNativeModule } from 'expo';

type Recognition = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

// Older Android preview APKs can still use updates that include the keyboard fix.
export const speechRecognition = requireOptionalNativeModule<Recognition>('ExpoSpeechRecognition');
