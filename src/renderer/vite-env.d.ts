/// <reference types="vite/client" />
import type { StockPulseAPI } from '@shared/types';

declare global {
  interface Window {
    stockPulseAPI?: StockPulseAPI;
  }
}
