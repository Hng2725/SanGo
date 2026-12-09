import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';
const RAW_RESPONSE = Symbol('raw-response');
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (Reflect.getMetadata(RAW_RESPONSE, context.getHandler())) return next.handle();
    return next
      .handle()
      .pipe(
        map((data: unknown) =>
          context.switchToHttp().getResponse<{ statusCode: number }>().statusCode === 204 ||
          data === undefined
            ? undefined
            : { data },
        ),
      );
  }
}
