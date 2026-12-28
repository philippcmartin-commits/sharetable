/**
 * What an error message may say in a report. Everything else in it becomes "…". Only words that the engine of JavaScript, Node, SQLite and our own messages use,
 * in the case in which they use them, and none that is also the name of a person. When in doubt a word doesn't belong here.
 */
const LOWER = `a able about above access accept accepted address after again allowed already an and another answer any argument arguments array as asynchronously at attempt await be because been before
below between body boundary bound buffer by call called callback can cannot changed characters check circular class clone closed code column command component computer connect connection
constraint constructor context converting could created data database deadlock decode defined deleted descriptor destructure did disk does doesn doesn’t doesn't directory duplicate during
dynamically each element empty encoded end ended endpoint error event exceeded exist exists expected exported failed fetch fetching file find finished first folder for found free from full
function get go given had handle has have here hook hooks host if image import imported in index initialization initialized input instance integer into invalid is isn isn’t isn't it iterable
its itself key kind last length less limit line listen locked long loop lost malformed maximum meanwhile memory message method minified missing mode module more moment must network never new
no non-object not nothing null number object objects of old on once only open opened operation option or other out output own parameter parameters parse parsing part partial passed path
pattern permission permitted pipe port position process program promise properties property prototype provide provided range read reading ready reason received redirect refused reject
rejection rendered rendering request require required reset resolve resource response return returned ring row rows run running runs same script second seconds see serialize server set
setting signal size socket some source space specified stack start started state statement stop stopped stream string structure such support supported switch symbol syntax table takes target
than that the then there thread time timeout to token too transaction try type undefined unexpected unique unknown update updated up use used valid value values variable version wait waiting
was were when where which while whole why window with without work worker works write writing written wrong yet`;
/** As they begin a sentence. */
const CAPITAL = `A An Another Array Assignment Attempt Callback Cannot Class Component Could Did Duplicate Expected Failed Function Identifier Invalid Illegal It Maximum Minified Missing More No Not Nothing
Object Objects Port Promise Reduce Rendered String The There This Too Unexpected Unknown Unsupported Version`;
/** What a program calls things, and codes of the system. */
const NAMES = `API App CHECK FOREIGN I/O IPC JSON KEY Map NOT NULL Node PRIMARY React Set ShareTable Symbol UNIQUE URI URL WebSocket Windows EOF NaN`;
export const CODES: ReadonlySet<string> = new Set(`EACCES EADDRINUSE EADDRNOTAVAIL EAGAIN EAI_AGAIN EBADF EBUSY ECANCELED ECONNABORTED ECONNREFUSED ECONNRESET EEXIST EFAULT EINVAL EIO EISDIR ELOOP EMFILE ENAMETOOLONG ENETUNREACH ENFILE
ENOENT ENOEXEC ENOMEM ENOSPC ENOSYS ENOTCONN ENOTDIR ENOTEMPTY ENOTFOUND ENOTSUP EPERM EPIPE EPROTO EROFS ETIMEDOUT ETXTBSY EXDEV ERR_DLOPEN_FAILED ERR_INVALID_ARG_TYPE ERR_INVALID_ARG_VALUE
ERR_INVALID_STATE ERR_IPC_CHANNEL_CLOSED ERR_MODULE_NOT_FOUND ERR_OUT_OF_RANGE ERR_SERVER_ALREADY_LISTEN ERR_SERVER_NOT_RUNNING ERR_SOCKET_BAD_PORT ERR_SQLITE_ERROR ERR_STREAM_DESTROYED
ERR_STREAM_PREMATURE_CLOSE ERR_STREAM_WRITE_AFTER_END ERR_UNSUPPORTED_ESM_URL_SCHEME ERR_WORKER_OUT_OF_MEMORY ERR_WORKER_PATH invalidRequest invalidValue notSignedIn passwordNeeded
secondFactorNeeded wrongCsrfToken notAllowed notFound tooSlow conflict alreadyRunning idempotencyMismatch tooLarge wrongFileType tooManyRequests readLimitReached serverError busy offline`.split(/\s+/));
export const KINDS: ReadonlySet<string> = new Set(`Error TypeError RangeError ReferenceError SyntaxError EvalError URIError AggregateError AssertionError ApiError AppError ZodError SqliteError SystemError TimeoutError AbortError
InvalidStateError NotFoundError NotAllowedError NotSupportedError NetworkError QuotaExceededError SecurityError DataCloneError InvalidCharacterError HierarchyRequestError OperationError
UnknownError ConstraintError`.split(/\s+/));
export const WORDS: ReadonlySet<string> = new Set([LOWER, CAPITAL, NAMES].join(' ').split(/\s+/).concat([...CODES], [...KINDS]));
/** Parts of the language, so "….map is not a function" may say which one. */
export const PARTS_OF_LANGUAGE: ReadonlySet<string> = new Set(`length map filter find findIndex findLast forEach flatMap flat reduce some every includes indexOf join slice splice push pop shift sort reverse concat keys values entries
get set has add delete size then catch finally split trim replace replaceAll match matchAll test exec startsWith endsWith padStart toLowerCase toUpperCase toString toFixed at next call apply bind`.split(/\s+/));
