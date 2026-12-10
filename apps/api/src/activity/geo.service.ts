// Страна и регион по IP. База DB-IP Lite (CC BY 4.0) скачивается при сборке образа в GEOIP_DB_PATH.
// Без базы берём только страну из заголовка Cloudflare (если прокси включён), иначе «не определено».
// Сам IP нигде не сохраняем.
import { existsSync } from 'node:fs';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import { type CityResponse, type Reader, open } from 'maxmind';
import { requestIp } from './client.js';

export type Geo = { country: string | null; region: string | null };

const EMPTY: Geo = { country: null, region: null };

/** Частные и служебные адреса: в базе их нет, не тратим время. */
const PRIVATE_IP =
  /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|fc|fd|fe80:|::ffff:(10|127|192\.168)\.)/i;

/** Названия регионов Узбекистана из DB-IP приводим к привычным русским. */
const UZ_REGIONS: Record<string, string> = {
  tashkent: 'Ташкент',
  'tashkent city': 'Ташкент',
  'toshkent shahri': 'Ташкент',
  'tashkent region': 'Ташкентская обл.',
  'toshkent viloyati': 'Ташкентская обл.',
  samarqand: 'Самарканд',
  samarkand: 'Самарканд',
  'samarqand region': 'Самарканд',
  bukhara: 'Бухара',
  buxoro: 'Бухара',
  andijan: 'Андижан',
  andijon: 'Андижан',
  fergana: 'Фергана',
  "farg'ona": 'Фергана',
  fargona: 'Фергана',
  namangan: 'Наманган',
  qashqadaryo: 'Кашкадарья',
  kashkadarya: 'Кашкадарья',
  surxondaryo: 'Сурхандарья',
  surkhandarya: 'Сурхандарья',
  khorezm: 'Хорезм',
  xorazm: 'Хорезм',
  navoiy: 'Навои',
  navoi: 'Навои',
  jizzax: 'Джизак',
  jizzakh: 'Джизак',
  sirdaryo: 'Сырдарья',
  syrdarya: 'Сырдарья',
  karakalpakstan: 'Каракалпакстан',
  qoraqalpogiston: 'Каракалпакстан',
};

export function normalizeRegion(country: string | null, name?: string | null) {
  if (!name) return null;
  if (country !== 'UZ') return name;
  const key = name.toLowerCase().replace(/[‘’`ʻʼ]/g, "'").trim();
  const short = key.replace(/\s+(region|viloyati|province|oblast|shahri)$/, '');
  return UZ_REGIONS[key] ?? UZ_REGIONS[short] ?? name;
}

@Injectable()
export class GeoService implements OnModuleInit {
  private readonly log = new Logger(GeoService.name);
  private reader: Reader<CityResponse> | null = null;

  async onModuleInit() {
    const path = process.env.GEOIP_DB_PATH;
    if (!path) return;
    if (!existsSync(path)) {
      this.log.warn(`GEOIP_DB_PATH=${path}: файла нет, география только по Cloudflare`);
      return;
    }
    try {
      this.reader = await open<CityResponse>(path);
    } catch (err) {
      this.log.warn(`Не удалось открыть базу IP: ${String(err)}`);
    }
  }

  /** Для тестов: подставить свою базу. */
  setReader(reader: Reader<CityResponse> | null) {
    this.reader = reader;
  }

  lookup(req: Request): Geo {
    const cfCountry = req.headers['cf-ipcountry'];
    const ip = requestIp(req);
    let geo: Geo = EMPTY;
    if (ip && this.reader && !PRIVATE_IP.test(ip)) {
      try {
        const r = this.reader.get(ip.replace(/^::ffff:/, ''));
        const country = r?.country?.iso_code ?? null;
        geo = {
          country,
          region: normalizeRegion(
            country,
            r?.subdivisions?.[0]?.names?.en ?? r?.city?.names?.en,
          ),
        };
      } catch {
        geo = EMPTY;
      }
    }
    if (!geo.country && typeof cfCountry === 'string' && /^[A-Z]{2}$/.test(cfCountry))
      geo = { country: cfCountry, region: null };
    return geo;
  }
}
