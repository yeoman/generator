import { existsSync } from 'node:fs';
import path from 'node:path';
import { type SimpleGit, type SimpleGitOptions } from 'simple-git';

type GitParent = {
  destinationRoot(): string;
  createSimpleGit(options?: Partial<SimpleGitOptions>): SimpleGit;
};

class GitUtil {
  #parent: GitParent;

  constructor(parent: GitParent) {
    this.#parent = parent;
  }

  /**
   * A simple-git of the destination root, or of its closest existing folder: reading the config does not create the
   * destination root, and git finds the repository the destination root would be in.
   */
  #simpleGit(): SimpleGit {
    let baseDir = this.#parent.destinationRoot();
    while (!existsSync(baseDir) && path.dirname(baseDir) !== baseDir) {
      baseDir = path.dirname(baseDir);
    }

    return this.#parent.createSimpleGit({ baseDir });
  }

  /**
   * Retrieves user's name from Git in the global scope or the project scope
   * (it'll take what Git will use in the current context)
   * @return {Promise<string>} configured git name or undefined
   */
  async name(): Promise<string | undefined> {
    const { value } = await this.#simpleGit().getConfig('user.name');
    return value ?? undefined;
  }

  /**
   * Retrieves user's email from Git in the global scope or the project scope
   * (it'll take what Git will use in the current context)
   * @return {Promise<string>} configured git email or undefined
   */
  async email(): Promise<string | undefined> {
    const { value } = await this.#simpleGit().getConfig('user.email');
    return value ?? undefined;
  }
}

export abstract class GitMixin {
  // Declared only: the mixin is copied onto the prototype of the generator, its class fields are never initialized.
  declare _git?: GitUtil;

  get git(): GitUtil {
    if (!this._git) {
      this._git = new GitUtil(this as any);
    }

    return this._git;
  }
}
