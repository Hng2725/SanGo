import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import helmet from 'helmet';
import { ConfigService } from '@nestjs/config';
import type { Env } from './config/env';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const config = app.get(ConfigService<Env>);
  const trustProxy = config.get<string>('TRUST_PROXY');
  if (trustProxy) {
    const expressApp = app.getHttpAdapter().getInstance() as {
      set?: (setting: string, val: unknown) => void;
    };
    const parsedProxy =
      trustProxy === 'true'
        ? true
        : trustProxy === 'false'
          ? false
          : /^\d+$/.test(trustProxy)
            ? Number(trustProxy)
            : trustProxy;
    expressApp.set?.('trust proxy', parsedProxy);
  }
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.enableCors({
    origin: config
      .getOrThrow<string>('CORS_ORIGIN')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: true,
  });
  app.enableShutdownHooks();
  await app.listen(config.getOrThrow<number>('PORT'));
  if (process.env.NODE_ENV !== 'production') {
    Logger.log(
      `\nSanGo đã sẵn sàng:\n  Website     ${config.getOrThrow<string>('APP_URL').replace(/\/$/, '')}/\n  API health  http://localhost:${config.getOrThrow<number>('PORT')}/api/health\n  Mailpit     http://localhost:8025/\n`,
      'DevLinks',
    );
  }
}
void bootstrap();
