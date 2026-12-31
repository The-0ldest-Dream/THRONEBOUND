/// <reference types="vite/client" />
import type { ThroneboundApi } from '../../core/api';

declare global {
  interface Window {
    thronebound: ThroneboundApi;
  }
}
export {};
