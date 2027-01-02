/**
 * Shared shapes for the pure modules and their tests. This file is only read
 * by the type checker and editors; it has no runtime code.
 *
 * @typedef {Object} Pin
 * @property {number} x Normalised 0–1 across the plan
 * @property {number} y Normalised 0–1 down the plan
 * @property {string|null} colour Circuit id, or null for Off-piste
 * @property {string} number Digits, or empty
 * @property {string} caption Description text, capped at MAX_NOTE
 * @property {string} [personalNote] Local-only personal note, capped at MAX_PERSONAL_NOTE (never in a shared link)
 * @property {boolean} [done] Local-only session check-off (never in a shared link)
 */

/**
 * @typedef {Object} Colour
 * @property {string} id Id that travels in the URL
 * @property {string} code Single-letter code used as the link's circuit key
 * @property {string} label Display name
 * @property {string[]} colours One or two swatch colours
 * @property {string} ink Text colour on the swatch
 */

/**
 * @typedef {Object} Collection
 * @property {string} id
 * @property {string} name
 * @property {number} savedAt Last save time (ms)
 * @property {number} createdAt Creation time (ms)
 * @property {Pin[]} pins
 * @property {string} [importedFrom]
 * @property {string} [importedVersion]
 */

/**
 * @typedef {Object} Store
 * @property {string|null} current
 * @property {Collection[]} items
 */

/**
 * The slice of Web Storage the store needs, so tests can pass a fake.
 *
 * @typedef {Object} KeyValueStorage
 * @property {(key: string) => string|null} getItem
 * @property {(key: string, value: string) => void} setItem
 * @property {(key: string) => void} removeItem
 */

/**
 * @typedef {Object} DraftPin
 * @property {number} x
 * @property {number} y
 * @property {string|null} colour
 * @property {string|null} colourBase
 * @property {boolean} colourPicked
 * @property {boolean} colourDetected
 * @property {string} number
 * @property {string} numberBase
 * @property {boolean} numberPicked
 * @property {boolean} numberDetected
 */

/**
 * @typedef {Object} DetachedCollection
 * @property {string} id
 * @property {string} print
 */

/**
 * @typedef {Object} AppState
 * @property {Pin[]} pins
 * @property {Pin|null} pulsedPin
 * @property {number|null} selected
 * @property {string|null} collectionId
 * @property {string} pendingCollectionName
 * @property {DetachedCollection|null} detached
 * @property {DraftPin|null} draft
 * @property {boolean} composing
 * @property {boolean} picking
 * @property {boolean} addingNext
 * @property {number} zoom
 * @property {number} tx
 * @property {number} ty
 * @property {number} baseW
 * @property {number} baseH
 * @property {boolean} labels
 * @property {boolean} details
 * @property {boolean} snap
 * @property {'details'|'list'} cardView
 * @property {'pin'|'dot'|'tiny'} pinMode
 * @property {boolean} moving
 * @property {number|null} editingIndex
 * @property {string|null} circuitFilter
 * @property {'plan'|'circuit'|'recent'} problemSort
 * @property {boolean} hideDone
 */

/**
 * Every DOM node looked up once at boot by `els` in `src/core.mjs`.
 *
 * @typedef {Object} Elements
 * @property {HTMLDivElement} viewport
 * @property {HTMLDivElement} stage
 * @property {HTMLDivElement} markers
 * @property {HTMLDivElement} aim
 * @property {HTMLSpanElement} aimRaw
 * @property {HTMLElement} card
 * @property {HTMLButtonElement} cardHide
 * @property {HTMLButtonElement} cardShow
 * @property {HTMLSpanElement} cardDisc
 * @property {HTMLElement} cardNames
 * @property {HTMLHeadingElement} cardTitle
 * @property {HTMLParagraphElement} cardArea
 * @property {HTMLDivElement} descriptionBlock
 * @property {HTMLParagraphElement} cardNote
 * @property {HTMLDivElement} personalNotesBlock
 * @property {HTMLDivElement} personalNoteView
 * @property {HTMLParagraphElement} personalNoteText
 * @property {HTMLButtonElement} personalNoteToggle
 * @property {HTMLTextAreaElement} personalNoteInput
 * @property {HTMLDivElement} circuitFilter
 * @property {HTMLDivElement} problemTools
 * @property {HTMLSelectElement} problemSort
 * @property {HTMLButtonElement} hideDoneBtn
 * @property {HTMLDivElement} cardMenu
 * @property {HTMLButtonElement} cardMenuBtn
 * @property {HTMLElement} boardNote
 * @property {HTMLButtonElement} boardName
 * @property {HTMLInputElement} boardNameInput
 * @property {HTMLSpanElement} boardCreated
 * @property {HTMLButtonElement} boardHide
 * @property {HTMLButtonElement} boardAdd
 * @property {HTMLButtonElement} dropBtn
 * @property {HTMLButtonElement} addBtn
 * @property {HTMLButtonElement} tidyBtn
 * @property {HTMLButtonElement} editBtn
 * @property {HTMLButtonElement} moveBtn
 * @property {HTMLButtonElement} deleteBtn
 * @property {HTMLButtonElement} problemsBtn
 * @property {HTMLDivElement} cardDetails
 * @property {HTMLDivElement} cardList
 * @property {HTMLSpanElement} pinPos
 * @property {HTMLButtonElement} prevPin
 * @property {HTMLButtonElement} nextPin
 * @property {HTMLButtonElement} pinDoneBtn
 * @property {HTMLButtonElement} labelsBtn
 * @property {HTMLSpanElement} labelsText
 * @property {HTMLButtonElement} pinSizeBtn
 * @property {HTMLSpanElement} pinSizeText
 * @property {HTMLButtonElement} snapBtn
 * @property {HTMLSpanElement} snapText
 * @property {HTMLButtonElement} undoBtn
 * @property {HTMLButtonElement} redoBtn
 * @property {HTMLButtonElement} savedBtn
 * @property {HTMLDivElement} pickbar
 * @property {HTMLSpanElement} pickText
 * @property {HTMLSpanElement} pickWall
 * @property {HTMLButtonElement} pickCancel
 * @property {HTMLUListElement} problemList
 * @property {HTMLDivElement} problemProgress
 * @property {HTMLSpanElement} problemDoneCount
 * @property {HTMLButtonElement} clearDoneBtn
 * @property {HTMLParagraphElement} problemEmpty
 * @property {HTMLDialogElement} collections
 * @property {HTMLDivElement} collectionsView
 * @property {HTMLDivElement} aboutView
 * @property {HTMLButtonElement} aboutBtn
 * @property {HTMLButtonElement} aboutBackBtn
 * @property {HTMLUListElement} collectionList
 * @property {HTMLParagraphElement} collectionsEmpty
 * @property {HTMLSpanElement} collectionsStatusText
 * @property {HTMLButtonElement} collectionsUndo
 * @property {HTMLParagraphElement} collectionsSaved
 * @property {HTMLParagraphElement} collectionsUpdate
 * @property {HTMLDivElement} collectionsWarning
 * @property {HTMLSpanElement} collectionsWarningText
 * @property {HTMLDivElement} collectionsWarningActions
 * @property {HTMLButtonElement} warningExportBtn
 * @property {HTMLButtonElement} warningDeleteBtn
 * @property {HTMLButtonElement} newCollectionBtn
 * @property {HTMLFormElement} newCollectionForm
 * @property {HTMLInputElement} newCollectionName
 * @property {HTMLButtonElement} newCollectionCancel
 * @property {HTMLButtonElement} duplicateBtn
 * @property {HTMLDialogElement} shareCard
 * @property {HTMLHeadingElement} shareCardTitle
 * @property {HTMLParagraphElement} shareCardStatus
 * @property {HTMLParagraphElement} shareCardHint
 * @property {HTMLDivElement} shareCircuits
 * @property {HTMLDivElement} shareCircuitChips
 * @property {HTMLButtonElement} shareCircuitsAll
 * @property {HTMLDivElement} sharePreviewImage
 * @property {HTMLImageElement} sharePreviewImg
 * @property {HTMLDivElement} shareLinkPreview
 * @property {HTMLParagraphElement} shareLinkText
 * @property {HTMLButtonElement} shareLinkQr
 * @property {HTMLParagraphElement} shareFileSize
 * @property {HTMLButtonElement} shareGoBtn
 * @property {HTMLButtonElement} shareCopyBtn
 * @property {HTMLButtonElement} sharePrintBtn
 * @property {HTMLDivElement} printSheet
 * @property {HTMLButtonElement} importBtn
 * @property {HTMLButtonElement} exportAllBtn
 * @property {HTMLInputElement} importFile
 * @property {HTMLDialogElement} composer
 * @property {HTMLFormElement} pinForm
 * @property {HTMLParagraphElement} composerDraftNote
 * @property {HTMLHeadingElement} composerTitle
 * @property {HTMLSpanElement} composerWhere
 * @property {HTMLDivElement} colours
 * @property {HTMLButtonElement} colourChip
 * @property {HTMLSpanElement} colourChipDisc
 * @property {HTMLSpanElement} colourChipText
 * @property {HTMLDivElement} colourPicker
 * @property {HTMLParagraphElement} colourHint
 * @property {HTMLLabelElement} numberChip
 * @property {HTMLTextAreaElement} caption
 * @property {HTMLInputElement} number
 * @property {HTMLButtonElement} discardDraftBtn
 * @property {HTMLButtonElement} savePin
 * @property {HTMLButtonElement} nextPinBtn
 * @property {HTMLDivElement} toastStack
 * @property {HTMLDivElement} toast
 * @property {HTMLSpanElement} toastText
 * @property {HTMLButtonElement} toastAction
 * @property {HTMLDivElement} liveStatus
 */

export {};
