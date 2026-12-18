/**
 * Heavy client libraries, loaded the first time they are needed rather than
 * when an instance starts. Every function shares one module, so each cold
 * start used to load googleapis (about 0.9 s on its own), the speech and
 * text-to-speech clients and twilio, even to answer a chat message.
 *
 * Only types are imported at the top of this file; TypeScript drops those
 * imports, so nothing here runs until a getter is called.
 */
import type { google as GoogleNamespace } from 'googleapis';
import type { SpeechClient, protos as SpeechProtos } from '@google-cloud/speech';
import type { TextToSpeechClient } from '@google-cloud/text-to-speech';

let googleNamespace: typeof GoogleNamespace | null = null;
let speech: SpeechClient | null = null;
let textToSpeech: TextToSpeechClient | null = null;

/** The `google` export of googleapis (auth, slides, drive, calendar, translate). */
export function googleApis(): typeof GoogleNamespace {
  if (!googleNamespace) {
    googleNamespace = (require('googleapis') as typeof import('googleapis')).google;
  }
  return googleNamespace;
}

export function speechClient(): SpeechClient {
  if (!speech) {
    const { SpeechClient: Client } = require('@google-cloud/speech') as typeof import('@google-cloud/speech');
    speech = new Client();
  }
  return speech;
}

/** Speech-to-text protocol enums (audio encodings). */
export function speechProtos(): typeof SpeechProtos {
  return (require('@google-cloud/speech') as typeof import('@google-cloud/speech')).protos;
}

export function textToSpeechClient(): TextToSpeechClient {
  if (!textToSpeech) {
    const { TextToSpeechClient: Client } =
      require('@google-cloud/text-to-speech') as typeof import('@google-cloud/text-to-speech');
    textToSpeech = new Client();
  }
  return textToSpeech;
}
