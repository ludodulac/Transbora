// The Node/SQLite tests import worker.mjs; workerd uses this entrypoint.
// This is an internal binding, not a public route or a credential data store.
import {DurableObject} from 'cloudflare:workers';
import {deriveWorkspacePassword} from '../backend/workspace-password.mjs';
export {default} from './worker.mjs';

export class PasswordKdf extends DurableObject {
  async derive(password,salt){
    return deriveWorkspacePassword(password,salt);
  }
}
