-- Antoine's active projects, with the portfolio's Category (Science, Art-science, Art) and Subcategory themes.
-- Projects, categories and themes belong to the user whose email appears in the three owner statements below.
-- Locally that is the dev user. On the deployed app, sign in once, put your sign-in email
-- in all three places, then run: npx wrangler d1 execute meta-organizer --remote --file seed/portfolio.sql

-- Category: the three portfolio sections, in the palette's fixed order.
INSERT OR IGNORE INTO tags (id, group_id, name, color, icon, position) VALUES
  ('tag-science', 'grp-category', 'Science', 'blue-3', 'microscope', 0),
  ('tag-artscience', 'grp-category', 'Art-science', 'violet-1', 'dna', 1);
-- Categories hold the blue to magenta arc of the wheel, from science to art.
-- Their icons start calendar event titles.
UPDATE tags SET color = 'blue-3', icon = coalesce(icon, 'microscope') WHERE id = 'tag-science';
UPDATE tags SET color = 'violet-1', icon = coalesce(icon, 'dna') WHERE id = 'tag-artscience';
UPDATE tags SET color = 'magenta-3', icon = coalesce(icon, 'palette'), position = 2 WHERE id = 'tag-art';
DELETE FROM tags WHERE id IN ('tag-research', 'tag-software', 'tag-teaching', 'tag-writing', 'tag-admin');

-- Subcategory: themes that cut across the three sections, shown as badges.
INSERT OR IGNORE INTO tag_groups (id, name, position, marker, badge) VALUES ('grp-subcategory', 'Subcategory', 1, 'icon', 'round');
UPDATE tag_groups SET badge = 'round' WHERE id = 'grp-subcategory';
UPDATE tag_groups SET position = 2, badge = 'square' WHERE id = 'grp-output';
INSERT OR IGNORE INTO tags (id, group_id, name, color, icon, position) VALUES
  ('tag-creativity', 'grp-subcategory', 'Creativity', 'neutral', 'sparkles', 0),
  ('tag-bci', 'grp-subcategory', 'BCI', 'neutral', 'brain-circuit', 1),
  ('tag-nature', 'grp-subcategory', 'Nature', 'neutral', 'leaf', 2),
  ('tag-music', 'grp-subcategory', 'Music', 'neutral', 'music', 3),
  ('tag-image', 'grp-subcategory', 'Image', 'neutral', 'image', 4),
  ('tag-language', 'grp-subcategory', 'Language', 'neutral', 'languages', 5),
  ('tag-consciousness', 'grp-subcategory', 'Consciousness', 'neutral', 'eye', 6),
  ('tag-ai', 'grp-subcategory', 'AI', 'neutral', 'bot', 7),
  ('tag-symbolism', 'grp-subcategory', 'Symbolism', 'neutral', 'infinity', 8);

-- Output: kinds of work these projects produce beyond the default list.
INSERT OR IGNORE INTO tags (id, group_id, name, color, icon, position) VALUES
  ('tag-book', 'grp-output', 'Book', 'neutral', 'book-open', 8),
  ('tag-album', 'grp-output', 'Album', 'neutral', 'disc-3', 9),
  ('tag-website', 'grp-output', 'Website', 'neutral', 'globe', 10);
-- Album and Exhibition keep icons apart from the Music and Image subcategories.
UPDATE tags SET icon = 'disc-3' WHERE id = 'tag-album';
UPDATE tags SET icon = 'landmark' WHERE id = 'tag-exhibition';
-- Outputs hold the red to cyan side of the wheel. Public work sits in red, coral and orange, texts in
-- yellow and lime, releases in green, teal and cyan. Each output has its own hue, or a shade far from
-- the other output on a shared hue, so any two outputs differ by at least 11.6 (OKLab, normal vision).
UPDATE tags SET color = CASE id
  WHEN 'tag-talk' THEN 'red-2'
  WHEN 'tag-performance' THEN 'coral-1'
  WHEN 'tag-exhibition' THEN 'coral-3'
  WHEN 'tag-installation' THEN 'orange-4'
  WHEN 'tag-paper' THEN 'yellow-1'
  WHEN 'tag-grant' THEN 'yellow-3'
  WHEN 'tag-book' THEN 'lime-4'
  WHEN 'tag-release' THEN 'green-1'
  WHEN 'tag-album' THEN 'green-3'
  WHEN 'tag-dataset' THEN 'teal-2'
  WHEN 'tag-website' THEN 'cyan-4'
END
WHERE id IN ('tag-talk', 'tag-performance', 'tag-installation', 'tag-exhibition', 'tag-paper', 'tag-book',
  'tag-grant', 'tag-release', 'tag-dataset', 'tag-website', 'tag-album');
-- Outputs list in wheel order, so each family sits together in menus, lanes and matrix columns.
UPDATE tags SET position = CASE id
  WHEN 'tag-talk' THEN 0
  WHEN 'tag-performance' THEN 1
  WHEN 'tag-exhibition' THEN 2
  WHEN 'tag-installation' THEN 3
  WHEN 'tag-paper' THEN 4
  WHEN 'tag-grant' THEN 5
  WHEN 'tag-book' THEN 6
  WHEN 'tag-release' THEN 7
  WHEN 'tag-album' THEN 8
  WHEN 'tag-dataset' THEN 9
  WHEN 'tag-website' THEN 10
END
WHERE group_id = 'grp-output' AND id IN ('tag-talk', 'tag-performance', 'tag-installation', 'tag-exhibition',
  'tag-paper', 'tag-book', 'tag-grant', 'tag-release', 'tag-dataset', 'tag-website', 'tag-album');

INSERT OR IGNORE INTO projects (id, owner_id, title, summary, status)
SELECT v.column1, u.id, v.column2, v.column3, 'active'
FROM (VALUES
  ('pf-rl-neurofeedback', 'RL-neurofeedback', ''),
  ('pf-latent-semantics', 'Latent semantics', ''),
  ('pf-online-pareidolia', 'Online pareidolia', ''),
  ('pf-auditory-pareidolia', 'Auditory pareidolia', ''),
  ('pf-meg-pareidolia', 'MEG pareidolia', ''),
  ('pf-pareidolia-nature', 'Pareidolia in nature', ''),
  ('pf-temporal-pid', 'Temporal PID', ''),
  ('pf-dmt-harmonicity', 'DMT harmonicity', ''),
  ('pf-neuropheno-book', 'Neuropheno Book', ''),
  ('pf-sea-project', 'Sea Project', ''),
  ('pf-ambiguous-signs', 'Ambiguous Signs', ''),
  ('pf-eeg-lakota', 'EEG lakota symbols', ''),
  ('pf-frontiers-topic', 'Frontiers Topic Editor', ''),
  ('pf-meditation-pareidolia', 'Meditation and pareidolia', ''),
  ('pf-plant-connectivity', 'Plant Connectivity', ''),
  ('pf-harmonic-fingerprint', 'Harmonic Fingerprint', ''),
  ('pf-machine-pareidolia', 'Machine pareidolia', 'Toolbox and paper.'),
  ('pf-ecotones', 'Ecotones', ''),
  ('pf-lakota-latent', 'Lakota Symbols Latent Space', ''),
  ('pf-cellular-portraits', 'Cellular Portraits', ''),
  ('pf-parcours-jardin', 'Parcours Musical Jardin Botanique', ''),
  ('pf-lullaby', 'Lullaby', ''),
  ('pf-reak-vision-quest', 'Re-Ak Vision Quest', ''),
  ('pf-adalog', 'Adalog', ''),
  ('pf-attuning-website', 'Attuning to Nature website', ''),
  ('pf-fs-album', 'F&S Album', ''),
  ('pf-solo-album', 'Solo Album', ''),
  ('pf-chamades', 'Chamades', ''),
  ('pf-photo-exhibitions', 'Photography exhibitions', ''),
  ('pf-traite-photo', 'Traité photographie expérientielle', ''),
  ('pf-cantus', 'Cantus app', 'Voicing engine.'),
  ('pf-codex', 'Codex of ideas website', '')
) AS v
JOIN users u ON u.email = 'antoine@example.com';

INSERT OR IGNORE INTO project_members (project_id, user_id, role)
SELECT p.id, u.id, 'owner'
FROM projects p
JOIN users u ON u.email = 'antoine@example.com'
WHERE p.id LIKE 'pf-%';

-- The portfolio's categories and themes belong to the same person. Outputs stay common.
UPDATE tags SET owner_id = (SELECT id FROM users WHERE email = 'antoine@example.com')
WHERE group_id IN ('grp-category', 'grp-subcategory');

-- Categories follow the portfolio sections. Outputs are set only where the title names them.
INSERT OR IGNORE INTO project_tags (project_id, tag_id) VALUES
  ('pf-rl-neurofeedback', 'tag-science'),
  ('pf-latent-semantics', 'tag-science'),
  ('pf-online-pareidolia', 'tag-science'),
  ('pf-auditory-pareidolia', 'tag-science'),
  ('pf-meg-pareidolia', 'tag-science'),
  ('pf-pareidolia-nature', 'tag-science'),
  ('pf-temporal-pid', 'tag-science'),
  ('pf-dmt-harmonicity', 'tag-science'),
  ('pf-neuropheno-book', 'tag-science'),
  ('pf-neuropheno-book', 'tag-book'),
  ('pf-sea-project', 'tag-science'),
  ('pf-ambiguous-signs', 'tag-science'),
  ('pf-eeg-lakota', 'tag-science'),
  ('pf-frontiers-topic', 'tag-science'),
  ('pf-meditation-pareidolia', 'tag-science'),
  ('pf-plant-connectivity', 'tag-science'),
  ('pf-harmonic-fingerprint', 'tag-science'),
  ('pf-machine-pareidolia', 'tag-science'),
  ('pf-machine-pareidolia', 'tag-release'),
  ('pf-machine-pareidolia', 'tag-paper'),
  ('pf-ecotones', 'tag-artscience'),
  ('pf-lakota-latent', 'tag-artscience'),
  ('pf-cellular-portraits', 'tag-artscience'),
  ('pf-parcours-jardin', 'tag-artscience'),
  ('pf-lullaby', 'tag-artscience'),
  ('pf-reak-vision-quest', 'tag-artscience'),
  ('pf-adalog', 'tag-artscience'),
  ('pf-attuning-website', 'tag-artscience'),
  ('pf-attuning-website', 'tag-website'),
  ('pf-fs-album', 'tag-art'),
  ('pf-fs-album', 'tag-album'),
  ('pf-solo-album', 'tag-art'),
  ('pf-solo-album', 'tag-album'),
  ('pf-chamades', 'tag-art'),
  ('pf-photo-exhibitions', 'tag-art'),
  ('pf-photo-exhibitions', 'tag-exhibition'),
  ('pf-traite-photo', 'tag-art'),
  ('pf-traite-photo', 'tag-book'),
  ('pf-cantus', 'tag-release'),
  ('pf-codex', 'tag-website');

-- Subcategories, set where the title or the research line makes the theme clear.
INSERT OR IGNORE INTO project_tags (project_id, tag_id) VALUES
  ('pf-rl-neurofeedback', 'tag-bci'),
  ('pf-rl-neurofeedback', 'tag-ai'),
  ('pf-latent-semantics', 'tag-language'),
  ('pf-latent-semantics', 'tag-ai'),
  ('pf-online-pareidolia', 'tag-creativity'),
  ('pf-online-pareidolia', 'tag-image'),
  ('pf-auditory-pareidolia', 'tag-creativity'),
  ('pf-meg-pareidolia', 'tag-creativity'),
  ('pf-meg-pareidolia', 'tag-image'),
  ('pf-pareidolia-nature', 'tag-creativity'),
  ('pf-pareidolia-nature', 'tag-nature'),
  ('pf-pareidolia-nature', 'tag-image'),
  ('pf-dmt-harmonicity', 'tag-consciousness'),
  ('pf-neuropheno-book', 'tag-consciousness'),
  ('pf-sea-project', 'tag-nature'),
  ('pf-ambiguous-signs', 'tag-symbolism'),
  ('pf-eeg-lakota', 'tag-symbolism'),
  ('pf-meditation-pareidolia', 'tag-creativity'),
  ('pf-meditation-pareidolia', 'tag-consciousness'),
  ('pf-plant-connectivity', 'tag-nature'),
  ('pf-machine-pareidolia', 'tag-creativity'),
  ('pf-machine-pareidolia', 'tag-ai'),
  ('pf-machine-pareidolia', 'tag-image'),
  ('pf-ecotones', 'tag-nature'),
  ('pf-lakota-latent', 'tag-symbolism'),
  ('pf-lakota-latent', 'tag-ai'),
  ('pf-cellular-portraits', 'tag-image'),
  ('pf-parcours-jardin', 'tag-music'),
  ('pf-parcours-jardin', 'tag-nature'),
  ('pf-lullaby', 'tag-music'),
  ('pf-attuning-website', 'tag-nature'),
  ('pf-fs-album', 'tag-music'),
  ('pf-solo-album', 'tag-music'),
  ('pf-photo-exhibitions', 'tag-image'),
  ('pf-traite-photo', 'tag-image'),
  ('pf-cantus', 'tag-music');

-- Descriptions drawn from each project's repository, set only where the repository text confirms what
-- the project is. A project that already carries another summary keeps it.
UPDATE projects SET summary = CASE id
  WHEN 'pf-latent-semantics' THEN 'Python toolbox that describes the geometry of a text from sentence-transformer embeddings, through four lenses (complexity and diversity, compositional alignment, sequential dynamics, thematic attractors). A companion paper tests it on rated literary corpora.'
  WHEN 'pf-online-pareidolia' THEN 'Online experiment behind the manuscript Image statistics and trait creativity jointly shape visual pareidolia. About 580 participants described what they saw in fractal-noise patches at three fractal-dimension levels, before and after the Divergent Association Task.'
  WHEN 'pf-auditory-pareidolia' THEN 'Research program on hearing meaning in ambiguous sound, carrying the fractal pareidolia approach over to audio. It includes the framework paper The Generating Space of Auditory Pareidolia, the essay Reading the Wind, and the apophony stimulus toolbox.'
  WHEN 'pf-meg-pareidolia' THEN 'Analysis pipeline for MEG recorded during the fractal pareidolia task, covering spectral parameterization, DFA, connectivity, source reconstruction, GLMs and machine learning.'
  WHEN 'pf-pareidolia-nature' THEN 'Study testing whether the mythologies of cultures in different biomes carry a recoverable visual signature of those biomes. Motifs from Berezkin''s catalogue are embedded with SigLIP-2 and aligned with iNaturalist and Places365 images.'
  WHEN 'pf-temporal-pid' THEN 'Partial and Integrated Information Decomposition (PID, PhiID) applied to how a signal''s past informs its present, tested on toy systems, Kuramoto oscillators and EEG. A technical report covers human EEG across sleep stages.'
  WHEN 'pf-dmt-harmonicity' THEN 'EEG analysis of neural harmonicity under DMT, using the Timmermann et al. (2019) dataset. Harmonicity is measured as global harmonic richness, peak consonance and harmonic coupling between channels, alongside alpha and Lempel-Ziv complexity. The manuscript is Harmonic Reorganization of the Human Brain under DMT.'
  WHEN 'pf-neuropheno-book' THEN 'Neurophenomenology: What It Is, How to Do It and What It Could Be, a book by the Ecologies of Experience Ensemble (E3). Its companion website carries a toolkit, a glossary, interactive figures and printable appendices.'
  WHEN 'pf-sea-project' THEN 'Study of how the rhythms of the sea synchronize with brain and body signals, and how cultural perceptions of the sea shape that relation. Analyses cover wave oscillations, sea audio and the fractal dimension of images.'
  WHEN 'pf-eeg-lakota' THEN 'PsychoPy EEG experiment (DSI-24 headset) in which participants view 20 Lakota symbols, rate how meaningful each is and write word associations. Part of the Yuíyeskapi project, run under the CARE principles for Indigenous data.'
  WHEN 'pf-plant-connectivity' THEN 'Electrophysiology recorded from eight plant species in spring 2024, analyzed for harmonic connectivity between plants over time and turned into music.'
  WHEN 'pf-harmonic-fingerprint' THEN 'A single harmonic fingerprint built from the five BioTuner descriptor families, computed on any one-dimensional biosignal so signals can be compared across modalities.'
  WHEN 'pf-machine-pareidolia' THEN 'Toolbox and paper. Compares human pareidolia in fractal noise with how the CLIP vision-language model reads the same images. People and the model agree on how strongly an image evokes a percept and differ on what they see.'
  WHEN 'pf-ecotones' THEN 'EcoTones of the Mind matches the harmonic structure of a signal (EEG, a field recording or a live microphone) to a corpus of natural ecosystem sounds and reports the species, biome and geophony it sits closest to. Built for exhibitions, installations and research on brain–nature resonance.'
  WHEN 'pf-cellular-portraits' THEN 'Generative sonification that turns cellular microscopy images (plant, human and mixed) into evolving musical compositions. Image features set the sonic identity, the attention path of a Continuous Thought Machine drives the melody, and MaxMSP synthesizes the sound. Made with Kairos Hive for the CIUSSS du Centre-Sud-de-l''Île-de-Montréal.'
  WHEN 'pf-adalog' THEN 'Python app for recording neurophenomenological data with goofi-pipe. Its interface captures text, drawings and EEG signals during experimental sessions.'
  WHEN 'pf-attuning-website' THEN 'Website at attuningtonature.earth for a scientific and artistic project on how humans attune to and couple with their environments. Built with Next.js on Cloudflare, it collects stories and myths of connection to nature, typed or spoken.'
  WHEN 'pf-fs-album' THEN 'Even If I Die, an eight-track album by Feather and Sun (Antoine and Marc), distributed through CD Baby. The singles Passing By and Even If I Die come out on 2026-10-30 and 2026-11-27, and the album on 2027-02-28.'
  WHEN 'pf-cantus' THEN 'Voicing engine. Turns a cappella singing into ranked harmony suggestions, going from audio to pitch, notes and chord alternatives, with Continuous, Adaptive and Breathing accompaniment modes. The project is moving to the name Synaphe.'
  WHEN 'pf-codex' THEN 'Illustrated encyclopedia in the spirit of the Codex Seraphinianus, where ideas are living beings with organs and a Linnaean taxonomy, and crossing, feeding or decaying them yields new ideas. A Python engine (cyclogenus) builds one page per being, with images drawn by FLUX.'
END
WHERE id IN ('pf-latent-semantics', 'pf-online-pareidolia', 'pf-auditory-pareidolia', 'pf-meg-pareidolia', 'pf-pareidolia-nature', 'pf-temporal-pid', 'pf-dmt-harmonicity', 'pf-neuropheno-book', 'pf-sea-project', 'pf-eeg-lakota', 'pf-plant-connectivity', 'pf-harmonic-fingerprint', 'pf-machine-pareidolia', 'pf-ecotones', 'pf-cellular-portraits', 'pf-adalog', 'pf-attuning-website', 'pf-fs-album', 'pf-cantus', 'pf-codex')
  AND summary IN ('', 'Toolbox and paper.', 'Voicing engine.');
