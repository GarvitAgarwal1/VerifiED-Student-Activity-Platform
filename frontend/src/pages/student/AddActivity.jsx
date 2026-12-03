import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import toast from 'react-hot-toast';
import { UploadCloud, FileText, X, ShieldCheck, Sparkles } from 'lucide-react';
import { createActivity } from '../../api/activities';
import { extractApiError } from '../../api/errors';
import { PageTransition, MotionCard } from '../../components/ui';

const CATEGORIES = [
  { value: 'technical', label: 'Technical' },
  { value: 'hackathon', label: 'Hackathon' },
  { value: 'sports', label: 'Sports' },
  { value: 'cultural', label: 'Cultural' },
  { value: 'ncc_nss', label: 'NCC/NSS' },
  { value: 'certification', label: 'Certification' },
  { value: 'internship', label: 'Internship' },
  { value: 'publication', label: 'Publication' },
  { value: 'workshop', label: 'Workshop' },
  { value: 'social_service', label: 'Social Service' },
  { value: 'other', label: 'Other' },
];

const LEVELS = [
  { value: 'college', label: 'College' },
  { value: 'state', label: 'State' },
  { value: 'national', label: 'National' },
  { value: 'international', label: 'International' },
];

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AddActivity() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [file, setFile] = useState(null);

  const [formData, setFormData] = useState({
    title: '',
    category: 'technical',
    level: 'college',
    activity_date: '',
    organizer: '',
    description: '',
    position_or_result: '',
  });

  const onDrop = useCallback((acceptedFiles, fileRejections) => {
    if (fileRejections?.length) {
      const msg = fileRejections[0]?.errors?.[0]?.message || 'Unsupported file or exceeds 5MB limit';
      toast.error(msg);
      return;
    }
    if (acceptedFiles?.length) {
      setFile(acceptedFiles[0]);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/jpeg': ['.jpeg', '.jpg'],
      'image/png': ['.png'],
      'application/pdf': ['.pdf'],
    },
    maxSize: 5242880,
    multiple: false,
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      toast.error('Please upload a proof certificate');
      return;
    }

    setLoading(true);
    setUploadProgress(15);

    const data = new FormData();
    Object.entries(formData).forEach(([key, val]) => {
      data.append(key, val);
    });
    data.append('file', file);

    try {
      const created = await createActivity(data, (evt) => {
        if (evt.total) {
          const pct = Math.min(95, Math.round((evt.loaded / evt.total) * 100));
          setUploadProgress(pct);
        }
      });
      setUploadProgress(100);
      toast.success('Submitted! Background OCR running...');
      const highlightQuery = created?.id ? `?highlight=${created.id}` : '';
      navigate(`/student/activities${highlightQuery}`);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to submit activity'));
      setUploadProgress(0);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageTransition className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-950 dark:text-white">
          Submit New Activity
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          Upload your certificate and enter activity details. Claims are hashed with SHA-256, queued for background OCR, and reviewed by faculty.
        </p>
      </div>

      <MotionCard hover={false} padding="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label
                htmlFor="activity-title"
                className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
              >
                Activity Title *
              </label>
              <input
                id="activity-title"
                required
                type="text"
                name="title"
                value={formData.title}
                onChange={handleChange}
                placeholder="e.g. Smart India Hackathon 2026"
                className="input-field"
              />
            </div>

            <div>
              <label
                htmlFor="activity-organizer"
                className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
              >
                Organizer / Institution *
              </label>
              <input
                id="activity-organizer"
                required
                type="text"
                name="organizer"
                value={formData.organizer}
                onChange={handleChange}
                placeholder="e.g. Ministry of Education / IEEE"
                className="input-field"
              />
            </div>

            <div>
              <label
                htmlFor="activity-category"
                className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
              >
                Category *
              </label>
              <select
                id="activity-category"
                name="category"
                value={formData.category}
                onChange={handleChange}
                className="input-field"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="activity-level"
                className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
              >
                Competition Level *
              </label>
              <select
                id="activity-level"
                name="level"
                value={formData.level}
                onChange={handleChange}
                className="input-field"
              >
                {LEVELS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="activity-date"
                className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
              >
                Activity Date *
              </label>
              <input
                id="activity-date"
                required
                type="date"
                name="activity_date"
                value={formData.activity_date}
                onChange={handleChange}
                className="input-field"
              />
            </div>

            <div>
              <label
                htmlFor="activity-position"
                className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
              >
                Position / Result (Optional)
              </label>
              <input
                id="activity-position"
                type="text"
                name="position_or_result"
                value={formData.position_or_result}
                onChange={handleChange}
                placeholder="e.g. 1st Place, Finalist, Participant"
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="activity-description"
              className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
            >
              Description / Details
            </label>
            <textarea
              id="activity-description"
              name="description"
              value={formData.description}
              onChange={handleChange}
              rows={3}
              placeholder="Briefly describe your project or contribution..."
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-2">
              Proof Certificate *
            </label>
            <div
              {...getRootProps()}
              className={`flex flex-col items-center justify-center px-6 py-7 border-2 border-dashed rounded-2xl cursor-pointer transition-colors ${
                isDragActive
                  ? 'border-purple-500 bg-purple-50/70 dark:bg-purple-950/30'
                  : 'border-neutral-300 dark:border-neutral-800 hover:border-purple-400 dark:hover:border-purple-700 bg-neutral-50/60 dark:bg-neutral-900/50'
              }`}
            >
              <input {...getInputProps()} />
              <div className="p-3 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-200/70 dark:border-purple-800/50 mb-3">
                <UploadCloud className="h-6 w-6" />
              </div>

              {file ? (
                <div className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="h-5 w-5 text-purple-600 dark:text-purple-400 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                        {file.name}
                      </p>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove selected file"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFile(null);
                    }}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="text-center space-y-1">
                  <p className="text-sm text-neutral-700 dark:text-neutral-300">
                    <span className="font-semibold text-purple-600 dark:text-purple-400">
                      Click to select a file
                    </span>{' '}
                    or drag and drop
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    PNG, JPG, or PDF up to 5MB
                  </p>
                </div>
              )}
            </div>
          </div>

          {loading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-purple-600 dark:text-purple-400">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                  Uploading certificate & queueing OCR...
                </span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-neutral-900 overflow-hidden">
                <div
                  className="h-full bg-purple-600 transition-all duration-200"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800/40 p-3.5 flex items-start gap-2.5 text-xs text-purple-800 dark:text-purple-300">
            <ShieldCheck className="h-4 w-4 mt-0.5 flex-shrink-0" />
            <span>
              Instant submission returns in under a second while OCR parses certificate metadata in the background.
            </span>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate('/student')}
              className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-sm font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary px-6 py-2.5"
            >
              {loading ? 'Uploading & Submitting...' : 'Submit Activity'}
            </button>
          </div>
        </form>
      </MotionCard>
    </PageTransition>
  );
}
