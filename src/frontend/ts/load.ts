// The TypeScript and JavaScript projects where a run starts, each of which
// builds its own model when asked.

import type { Loader } from '../project.js';
import { buildModel, describe } from './build.js';
import { detect } from './detect.js';

export const loadProjects: Loader = (start, language) =>
  detect(start, language).map((project) => ({
    language: project.language,
    describe: () => describe(project),
    model: () => buildModel(project),
  }));
