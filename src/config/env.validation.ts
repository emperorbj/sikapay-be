import { plainToInstance, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: string = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @Matches(/^postgres(ql)?:\/\//, {
    message: 'DATABASE_URL must be a PostgreSQL connection URL',
  })
  DATABASE_URL: string;

  @MinLength(32, { message: 'JWT_SECRET must be at least 32 characters' })
  JWT_SECRET: string;

  @IsNotEmpty()
  BREVO_API_KEY: string;

  @IsEmail()
  BREVO_SENDER_EMAIL: string;

  @IsNotEmpty()
  BREVO_SENDER_NAME: string;

  // Address of the dashboard. Used for links in emails, and the only website
  // that may call the API from a browser.
  @IsUrl({ require_tld: false, require_protocol: true })
  APP_URL: string = 'http://localhost:5173';

  // How many of the hosting service's servers a request passes through before it
  // reaches us. If it is too high, visitors can fake their address.
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(5)
  TRUST_PROXY_HOPS: number = 0;

  // Turns on the pretend payment provider, where the customer picks the result
  // and no money moves. For development and demos only: with real merchants,
  // customers could mark their own payments as paid.
  @IsIn(['true', 'false'])
  MOCK_PROVIDER_ENABLED: string = 'false';

  // Encrypts merchants' webhook secrets in the database. If it is lost, every
  // merchant needs a new secret.
  @MinLength(32, {
    message: 'WEBHOOKS_ENCRYPTION_KEY must be at least 32 characters',
  })
  WEBHOOKS_ENCRYPTION_KEY: string;
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config);
  const errors = validateSync(env);

  if (errors.length > 0) {
    const messages = errors.flatMap((error) =>
      Object.values(error.constraints ?? {}),
    );
    throw new Error(`Invalid environment settings: ${messages.join('; ')}`);
  }

  return env;
}
