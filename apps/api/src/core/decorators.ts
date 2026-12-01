import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'veltris:public';
export const PRE_MFA = 'veltris:preMfa';
export const PLATFORM = 'veltris:platform';
export const PERMS = 'veltris:perms';
export const NO_TX = 'veltris:noTx';

/** Endpoint accessibile senza login. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Accessibile anche prima della verifica MFA o del cambio password obbligatorio. */
export const PreMfa = () => SetMetadata(PRE_MFA, true);
/** Funzioni di piattaforma riservate al Super Admin. */
export const Platform = () => SetMetadata(PLATFORM, true);
/** Richiede TUTTI i permessi indicati. */
export const Perm = (...codes: string[]) => SetMetadata(PERMS, { all: codes });
/** Richiede ALMENO UNO dei permessi indicati. */
export const AnyPerm = (...codes: string[]) => SetMetadata(PERMS, { any: codes });
/** Non aprire una transazione per la richiesta (es. download di file in streaming). */
export const NoTx = () => SetMetadata(NO_TX, true);
