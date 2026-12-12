import { type SimpleGit } from 'simple-git';
import { SpawnCommandGenerator } from './spawn-command.ts';

class GitUtil {
  #parent: { get simpleGit(): SimpleGit };

  constructor(parent: { get simpleGit(): SimpleGit }) {
    this.#parent = parent;
  }

  /**
   * Retrieves user's name from Git in the global scope or the project scope
   * (it'll take what Git will use in the current context)
   * @return {Promise<string>} configured git name or undefined
   */
  async name(): Promise<string | undefined> {
    const { value } = await this.#parent.simpleGit.getConfig('user.name');
    return value ?? undefined;
  }

  /**
   * Retrieves user's email from Git in the global scope or the project scope
   * (it'll take what Git will use in the current context)
   * @return {Promise<string>} configured git email or undefined
   */
  async email(): Promise<string | undefined> {
    const { value } = await this.#parent.simpleGit.getConfig('user.email');
    return value ?? undefined;
  }
}

/**
 * The git user of the generator: the last class of the actions, which `BaseGenerator` extends.
 */
export abstract class GitGenerator extends SpawnCommandGenerator {
  // Declared only: set at the first read of `git`.
  declare _git?: GitUtil;

  get git(): GitUtil {
    if (!this._git) {
      this._git = new GitUtil(this as any);
    }

    return this._git;
  }
}
