// Category suggested from a listing photo (#15). A small image classifier (MobileNet)
// runs in the browser: the photo never leaves the device. Its model (MobileNet v2 at
// half width, a few MB) is fetched from TensorFlow Hub the first time a provider picks
// a photo, then cached by the browser.
import { suggestCategory } from '@foodloop/shared'

// ImageNet's own food words, where the title rules would not catch them.
const IMAGENET = [
  ['Bakery', /\b(bagel|beigel|pretzel|bakery|bakeshop)\b/],
  ['Cooked meals', /\b(carbonara|potpie|burrito|guacamole|consomme|hot ?pot|meat ?loaf|cheeseburger|hotdog|hot dog|frankfurter|mashed potato|wok|frying pan)\b/],
  ['Fruit & vegetables', /\b(lemon|lime|pineapple|strawberry|granny smith|pomegranate|fig|jackfruit|custard apple|broccoli|cauliflower|zucchini|cucumber|bell pepper|mushroom|cabbage|artichoke|corn|squash|cardoon)\b/],
  ['Desserts', /\b(ice lolly|lollipop|trifle|chocolate sauce|candy|confectionery)\b/],
  ['Drinks', /\b(espresso|eggnog|red wine|beer|water bottle|cup|coffee ?mug|teapot|pitcher)\b/],
  ['Dairy', /\b(milk can)\b/],
  ['Packaged food', /\b(packet|carton|tin can|grocery store)\b/],
]

const MIN_CONFIDENCE = 0.15

function categoryOf(className) {
  const name = String(className).toLowerCase()
  for (const [category, re] of IMAGENET) if (re.test(name)) return category
  return suggestCategory(name)
}

/** The category with the most probability behind it, or null below 15% or for non-food. */
export function categoryFromPredictions(predictions) {
  const score = new Map()
  for (const { className, probability } of predictions ?? []) {
    const c = categoryOf(className)
    if (c) score.set(c, (score.get(c) ?? 0) + probability)
  }
  let best = null
  for (const [c, s] of score) if (s >= MIN_CONFIDENCE && (!best || s > best[1])) best = [c, s]
  return best?.[0] ?? null
}

let model = null
async function loadModel() {
  if (!model) {
    model = (async () => {
      const tf = await import('@tensorflow/tfjs-core')
      await import('@tensorflow/tfjs-backend-webgl')
      await import('@tensorflow/tfjs-backend-cpu')
      await tf.ready()
      const mobilenet = await import('@tensorflow-models/mobilenet')
      return mobilenet.load({ version: 2, alpha: 0.5 }) // clearly better on real photos than the smallest, still light
    })()
    model.catch(() => { model = null }) // offline or blocked: try again next time
  }
  return model
}

/** Resolves a category for an image URL (e.g. a blob: preview), or null. Never throws. */
export async function suggestCategoryFromPhoto(url) {
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const net = await loadModel()
    return categoryFromPredictions(await net.classify(img, 5))
  } catch {
    return null
  }
}
