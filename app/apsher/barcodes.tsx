import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { Barcode, getCode128Bits } from "@/components/barcode";
import { useApp } from "@/lib/local-store";
import {
  findBarcodeMatch,
  findBarcodeMatchFromScan,
  findBarcodeByName,
  normalizeBarcode,
  type BarcodeMatch,
} from "@/lib/barcode-lookup";
import { decodeBarcodeFromImage, pickBarcodeImage } from "@/lib/barcode-image";

const C = {
  navy: "#10253F",
  blue: "#2F78C9",
  blueLight: "#EAF3FC",
  bg: "#F6F8FB",
  white: "#FFFFFF",
  muted: "#68768A",
  border: "#DCE4EF",
  orange: "#F59E0B",
  green: "#16846E",
  red: "#CF4B4B",
};

type Entry = {
  id: string;
  type: "product" | "box-item" | "box";
  name: string;
  barcode: string;
  description?: string;
};

function itemBarcodeCodes(item: {
  barcode?: string;
  barcodeAliases?: string[];
}) {
  const seen = new Set<string>();
  return [...(item.barcodeAliases ?? []), item.barcode ?? ""].filter((code) => {
    const normalized = normalizeBarcode(code);
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });
}

function pdfBars(value: string) {
  const bits = getCode128Bits(value);
  if (!bits) return "";
  const bars: string[] = [];
  let start = -1;
  for (let index = 0; index <= bits.length; index += 1) {
    if (bits[index] === "1" && start < 0) start = index;
    if (bits[index] !== "1" && start >= 0) {
      bars.push(
        `<rect x="${start + 10}" y="4" width="${index - start}" height="92" fill="#111"/>`,
      );
      start = -1;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${bits.length + 20}" height="100" viewBox="0 0 ${bits.length + 20} 100" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" role="img" aria-label="${escapeHtml(value)}"><rect width="100%" height="100%" fill="#fff"/>${bars.join("")}</svg>`;
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ] ?? character,
  );
}

export default function BarcodesScreen() {
  const { data } = useApp();
  const router = useRouter();
  const [kind, setKind] = useState<"all" | "product" | "box">("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [printMode, setPrintMode] = useState<"single" | "grid">("grid");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [manualFeedback, setManualFeedback] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const scanHandled = useRef(false);
  const lastUnknownRef = useRef({ value: "", at: 0 });

  const entries = useMemo<Entry[]>(() => {
    const products: Entry[] =
      kind === "box"
        ? []
        : data.products.map((item) => ({
            id: `product-${item.id}`,
            type: "product",
            name: item.name,
            barcode: item.barcode,
            description: item.description,
          }));
    const boxItems: Entry[] =
      kind === "box"
        ? []
        : data.boxes.flatMap((box) =>
            box.items.flatMap((item) =>
              itemBarcodeCodes(item).map((barcode, index) => ({
                id: `box-item-${box.id}-${item.id}-${index}-${normalizeBarcode(barcode)}`,
                type: "box-item" as const,
                name: item.productName,
                barcode,
                description: [box.name || "صندوق بدون اسم", item.description]
                  .filter(Boolean)
                  .join(" · "),
              })),
            ),
          );
    const boxes: Entry[] =
      kind === "product"
        ? []
        : data.boxes.map((item) => ({
            id: `box-${item.id}`,
            type: "box",
            name: item.name || "صندوق بدون اسم",
            barcode: item.barcode,
            description: item.description,
          }));
    const query = search.trim().toLocaleLowerCase();
    return [...products, ...boxItems, ...boxes].filter((item) =>
      [item.name, item.barcode, item.description ?? ""].some((value) =>
        value.toLocaleLowerCase().includes(query),
      ),
    );
  }, [data.products, data.boxes, kind, search]);

  const switchKind = (next: "all" | "product" | "box") => {
    if (next !== kind) {
      setKind(next);
      setSelected([]);
      setSearch("");
    }
  };

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  const selectedEntries = selected.length
    ? entries.filter((entry) => selected.includes(entry.id))
    : entries;
  const boxItemBarcodeCount = data.boxes.reduce(
    (total, box) =>
      total +
      box.items.reduce(
        (count, item) => count + itemBarcodeCodes(item).length,
        0,
      ),
    0,
  );
  const productBarcodeCount = data.products.length + boxItemBarcodeCount;

  const exportPdf = async () => {
    if (!selectedEntries.length) return;
    const cards = selectedEntries
      .map(
        (entry) =>
          `<article class="card"><h2>${escapeHtml(entry.name)}</h2><p>${entry.type === "box" ? "صندوق" : entry.type === "box-item" ? "منتج داخل صندوق" : "منتج"}</p><div class="bars">${pdfBars(entry.barcode)}</div><strong>${escapeHtml(entry.barcode)}</strong></article>`,
      )
      .join("");
    const html = `<html dir="rtl"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font-family:Arial;padding:20px;color:#10253F}.sheet{display:grid;grid-template-columns:repeat(2,1fr);gap:18px}.card{text-align:center;border:1px solid #DCE4EF;border-radius:12px;padding:20px;break-inside:avoid;${printMode === "single" ? "page-break-after:always;min-height:90vh;display:flex;flex-direction:column;justify-content:center;" : ""}}h2{font-size:24px;margin:4px}.card p{color:#2F78C9}.bars{width:100%;height:90px;display:flex;align-items:center;justify-content:center;overflow:hidden;margin:18px 0;border:1px solid #DCE4EF;border-radius:10px;background:#fff}.bars svg{max-width:100%;height:90px}strong{font-size:15px;letter-spacing:2px}</style></head><body><main class="sheet">${cards}</main></body></html>`;
    const result = await Print.printToFileAsync({ html });
    if (
      Platform.OS !== "web" &&
      result.uri &&
      (await Sharing.isAvailableAsync())
    )
      await Sharing.shareAsync(result.uri, {
        mimeType: "application/pdf",
        dialogTitle: "تصدير باركود أبشر",
      });
  };

  const openScanner = async () => {
    if (Platform.OS === "web") {
      Alert.alert(
        "المسح بالكاميرا",
        "المسح بالكاميرا متاح داخل نسخة Android أو iOS.",
      );
      return;
    }
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert(
          "الكاميرا غير مفعّلة",
          "اسمح للتطبيق باستخدام الكاميرا من إعدادات الهاتف ثم أعد المحاولة.",
        );
        return;
      }
    }
    scanHandled.current = false;
    lastUnknownRef.current = { value: "", at: 0 };
    setScanFeedback("");
    setScannerOpen(true);
  };

  /** ينتقل مباشرة إلى المنتج أو الصندوق المطابق. */
  const navigateToMatch = (match: BarcodeMatch) => {
    if (match.type === "box")
      router.navigate({
        pathname: "/apsher/boxes",
        params: { boxId: match.boxId },
      });
    else if (match.type === "box-item")
      router.navigate({
        pathname: "/apsher/boxes",
        params: { boxId: match.boxId, itemId: match.itemId },
      });
    else
      router.navigate({
        pathname: "/apsher",
        params: { productId: match.productId },
      });
  };

  const onScan = (result: BarcodeScanningResult) => {
    if (scanHandled.current) return;
    const match = findBarcodeMatchFromScan(data, result);
    if (!match) {
      const value = [result.data, result.raw]
        .filter(
          (item, index, all) => Boolean(item) && all.indexOf(item) === index,
        )
        .join(" · ");
      const currentTime = Date.now();
      if (
        lastUnknownRef.current.value !== value ||
        currentTime - lastUnknownRef.current.at > 1500
      ) {
        lastUnknownRef.current = { value, at: currentTime };
        setScanFeedback(
          `قرأت ${result.type} غير مسجل: ${value || "قيمة فارغة"}. وجّه الكاميرا إلى باركود المنتج المطلوب؛ سيظل المسح مفتوحًا.`,
        );
      }
      return;
    }
    scanHandled.current = true;
    setScanFeedback("");
    setScannerOpen(false);
    navigateToMatch(match);
  };

  /** يقرأ باركودًا من صورة في المعرض ثم ينتقل للمطابق. */
  const scanFromImage = async () => {
    try {
      setImageBusy(true);
      setManualFeedback("");
      const uri = await pickBarcodeImage();
      if (!uri) return;
      const code = await decodeBarcodeFromImage(uri);
      if (!code) {
        setManualFeedback("لم أجد باركودًا واضحًا في الصورة. جرّب صورة أوضح.");
        return;
      }
      setManualCode(code);
      const match =
        findBarcodeMatch(data, code) ?? findBarcodeByName(data, code);
      if (!match) {
        setManualFeedback(`قرأت «${code}» لكنه غير مسجّل.`);
        return;
      }
      setManualFeedback("");
      setManualCode("");
      navigateToMatch(match);
    } catch (error) {
      setManualFeedback(
        error instanceof Error ? error.message : "تعذر قراءة الصورة.",
      );
    } finally {
      setImageBusy(false);
    }
  };

  /** تحقق يدوي من باركود مكتوب (أو اسم) ثم الانتقال إلى المطابق. */
  const verifyManualCode = () => {
    const value = manualCode.trim();
    const match = findBarcodeMatch(data, value) ?? findBarcodeByName(data, value);
    if (!match) {
      setManualFeedback("لا يوجد منتج أو صندوق بهذا الباركود أو الاسم.");
      return;
    }
    setManualFeedback("");
    setManualCode("");
    navigateToMatch(match);
  };

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>هوية المخزون</Text>
            <Text style={styles.title}>الباركود</Text>
            <Text style={styles.subtitle}>
              باركود تلقائي للمنتجات والصناديق مع طباعة مرنة.
            </Text>
          </View>
          <View style={styles.icon}>
            <Ionicons name="barcode-outline" size={30} color={C.blue} />
          </View>
        </View>
        <View style={styles.filters}>
          <Pressable
            onPress={() => switchKind("all")}
            style={[styles.filter, kind === "all" && styles.filterActive]}
          >
            <Ionicons
              name="list-outline"
              size={18}
              color={kind === "all" ? C.white : C.blue}
            />
            <Text
              style={[
                styles.filterText,
                kind === "all" && styles.filterTextActive,
              ]}
            >
              الكل ({productBarcodeCount + data.boxes.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => switchKind("product")}
            style={[styles.filter, kind === "product" && styles.filterActive]}
          >
            <Ionicons
              name="cube-outline"
              size={18}
              color={kind === "product" ? C.white : C.blue}
            />
            <Text
              style={[
                styles.filterText,
                kind === "product" && styles.filterTextActive,
              ]}
            >
              المنتجات ({productBarcodeCount})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => switchKind("box")}
            style={[styles.filter, kind === "box" && styles.filterBoxActive]}
          >
            <Ionicons
              name="file-tray-full-outline"
              size={18}
              color={kind === "box" ? C.white : C.orange}
            />
            <Text
              style={[
                styles.filterText,
                kind === "box" && styles.filterTextActive,
              ]}
            >
              الصناديق ({data.boxes.length})
            </Text>
          </Pressable>
        </View>
        <View style={styles.search}>
          <Ionicons name="search" size={20} color={C.blue} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="ابحث بالاسم أو الباركود"
            placeholderTextColor="#8D9AAF"
            style={styles.searchInput}
            textAlign="right"
          />
          <Pressable onPress={openScanner}>
            <Ionicons name="scan-outline" size={22} color={C.blue} />
          </Pressable>
        </View>
        <View style={styles.verifyBox}>
          <Text style={styles.verifyLabel}>تحقق أو ابحث بالاسم / الباركود</Text>
          <View style={styles.verifyRow}>
            <TextInput
              value={manualCode}
              onChangeText={(value) => {
                setManualCode(value);
                if (manualFeedback) setManualFeedback("");
              }}
              placeholder="اكتب الباركود أو الاسم ثم تحقق"
              placeholderTextColor="#8D9AAF"
              autoCapitalize="characters"
              onSubmitEditing={verifyManualCode}
              style={styles.verifyInput}
              textAlign="right"
            />
            <Pressable
              style={styles.verifyBtn}
              onPress={verifyManualCode}
              accessibilityLabel="تحقق"
            >
              <Ionicons name="navigate-outline" size={18} color={C.white} />
              <Text style={styles.verifyBtnText}>تحقق</Text>
            </Pressable>
          </View>
          <Pressable
            style={styles.imageScanBtn}
            onPress={() => void scanFromImage()}
            disabled={imageBusy}
            accessibilityLabel="قراءة باركود من صورة"
          >
            {imageBusy ? (
              <ActivityIndicator size="small" color={C.blue} />
            ) : (
              <Ionicons name="images-outline" size={18} color={C.blue} />
            )}
            <Text style={styles.imageScanText}>قراءة من صورة</Text>
          </Pressable>
          {manualFeedback ? (
            <Text style={styles.verifyFeedback}>{manualFeedback}</Text>
          ) : null}
        </View>
        <View style={styles.actionRow}>
          <Pressable style={styles.primary} onPress={exportPdf}>
            <Ionicons name="document-text-outline" size={20} color={C.white} />
            <Text style={styles.primaryText}>
              تصدير PDF ({selectedEntries.length})
            </Text>
          </Pressable>
          <Pressable
            style={styles.outline}
            onPress={() =>
              setSelected(
                selected.length === entries.length
                  ? []
                  : entries.map((entry) => entry.id),
              )
            }
          >
            <Text style={styles.outlineText}>
              {selected.length === entries.length ? "إلغاء الكل" : "تحديد الكل"}
            </Text>
          </Pressable>
        </View>
        <View style={styles.modeRow}>
          <Text style={styles.modeLabel}>طريقة الطباعة:</Text>
          <Pressable
            onPress={() => setPrintMode("grid")}
            style={[styles.mode, printMode === "grid" && styles.modeActive]}
          >
            <Text style={styles.modeText}>عدة في الصفحة</Text>
          </Pressable>
          <Pressable
            onPress={() => setPrintMode("single")}
            style={[styles.mode, printMode === "single" && styles.modeActive]}
          >
            <Text style={styles.modeText}>صفحة لكل باركود</Text>
          </Pressable>
        </View>
        {entries.map((entry) => (
          <Pressable
            key={`${entry.type}-${entry.id}`}
            onPress={() => toggle(entry.id)}
            style={[
              styles.card,
              selected.includes(entry.id) && styles.cardSelected,
            ]}
          >
            <View
              style={[
                styles.checkbox,
                selected.includes(entry.id) && styles.checkboxSelected,
              ]}
            >
              {selected.includes(entry.id) ? (
                <Ionicons name="checkmark" size={16} color={C.white} />
              ) : null}
            </View>
            <View style={styles.cardCopy}>
              <Text style={styles.cardName}>{entry.name}</Text>
              <Text style={styles.cardType}>
                {entry.type === "box"
                  ? "صندوق"
                  : entry.type === "box-item"
                    ? "منتج داخل صندوق"
                    : "منتج"}
              </Text>
              <Text style={styles.cardCode}>{entry.barcode}</Text>
              <View style={styles.barcodeWrap}>
                <Barcode
                  value={entry.barcode}
                  format="CODE128"
                  height={54}
                  maxWidth={250}
                />
              </View>
            </View>
          </Pressable>
        ))}
        {!entries.length ? (
          <View style={styles.empty}>
            <Ionicons name="barcode-outline" size={40} color={C.blue} />
            <Text style={styles.emptyTitle}>
              {kind === "all"
                ? "لا توجد منتجات أو صناديق بباركود"
                : kind === "product"
                  ? "لا توجد منتجات بباركود"
                  : "لا توجد صناديق بباركود"}
            </Text>
            <Text style={styles.emptyText}>
              {kind === "all"
                ? "أضف منتجًا عامًا أو صندوقًا لتوليد باركود تلقائي."
                : kind === "product"
                  ? "أضف منتجًا عامًا أو داخل صندوق لتوليد باركود قابل للمسح والطباعة."
                  : "أنشئ صندوقًا وسيتم إنشاء باركود خاص به."}
            </Text>
          </View>
        ) : null}
      </ScrollView>
      <Modal
        visible={scannerOpen}
        animationType="slide"
        onRequestClose={() => setScannerOpen(false)}
      >
        <View style={styles.scanner}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: [
                "code128",
                "code39",
                "code93",
                "qr",
                "ean13",
                "ean8",
                "upc_a",
                "upc_e",
                "itf14",
                "codabar",
                "pdf417",
                "aztec",
                "datamatrix",
              ],
            }}
            onBarcodeScanned={onScan}
            onMountError={() =>
              setScanFeedback("تعذر تشغيل الكاميرا. أغلق الشاشة وحاول مرة أخرى.")
            }
          />
          <View style={styles.scannerOverlay}>
            <Text style={styles.scannerTitle}>وجّه الكاميرا إلى الباركود</Text>
            {scanFeedback ? (
              <Text style={styles.scanFeedback}>{scanFeedback}</Text>
            ) : null}
            <Pressable
              style={styles.closeScanner}
              onPress={() => setScannerOpen(false)}
            >
              <Text style={styles.primaryText}>إغلاق</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingTop: 18,
    paddingBottom: 48,
    gap: 14,
    backgroundColor: C.bg,
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  headerCopy: { flex: 1, alignItems: "flex-end" },
  eyebrow: { color: C.orange, fontSize: 12, fontWeight: "800" },
  title: { color: C.navy, fontSize: 28, fontWeight: "900" },
  subtitle: {
    color: C.muted,
    fontSize: 13,
    textAlign: "right",
    lineHeight: 20,
    marginTop: 5,
  },
  icon: {
    width: 62,
    height: 62,
    borderRadius: 20,
    backgroundColor: C.blueLight,
    alignItems: "center",
    justifyContent: "center",
  },
  filters: { flexDirection: "row", gap: 8 },
  filterActive: { backgroundColor: C.blue, borderColor: C.blue },
  filterBoxActive: { backgroundColor: C.orange, borderColor: C.orange },
  filterText: { color: C.navy, fontSize: 12, fontWeight: "800" },
  filterTextActive: { color: C.white },
  filter: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  search: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 15,
    paddingHorizontal: 13,
  },
  searchInput: { flex: 1, color: C.navy, fontSize: 14, paddingVertical: 9 },
  verifyBox: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  verifyLabel: {
    color: C.navy,
    fontSize: 13,
    fontWeight: "900",
    textAlign: "right",
  },
  verifyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  verifyInput: {
    flex: 1,
    minHeight: 46,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: C.navy,
    fontSize: 14,
  },
  verifyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: C.blue,
  },
  verifyBtnText: { color: C.white, fontSize: 13, fontWeight: "900" },
  imageScanBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.blue,
    backgroundColor: C.blueLight,
  },
  imageScanText: { color: C.blue, fontSize: 13, fontWeight: "800" },
  verifyFeedback: { color: C.red, fontSize: 12, textAlign: "right" },
  actionRow: { flexDirection: "row", gap: 9 },
  primary: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: C.blue,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  primaryText: { color: C.white, fontSize: 13, fontWeight: "900" },
  outline: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  outlineText: { color: C.blue, fontSize: 12, fontWeight: "800" },
  modeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  modeLabel: { color: C.navy, fontSize: 12, fontWeight: "800" },
  mode: {
    borderRadius: 10,
    backgroundColor: C.white,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: C.border,
  },
  modeActive: { borderColor: C.orange, backgroundColor: "#FFF6DD" },
  modeText: { color: C.navy, fontSize: 10, fontWeight: "700" },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    backgroundColor: C.white,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: C.border,
    padding: 11,
  },
  cardSelected: { borderColor: C.blue, backgroundColor: C.blueLight },
  checkbox: {
    width: 25,
    height: 25,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxSelected: { backgroundColor: C.blue, borderColor: C.blue },
  cardCopy: { flex: 1, alignItems: "flex-end" },
  cardName: { color: C.navy, fontSize: 15, fontWeight: "900" },
  cardType: { color: C.blue, fontSize: 11, fontWeight: "800", marginTop: 2 },
  cardCode: { color: C.muted, fontSize: 10, letterSpacing: 1, marginTop: 3 },
  barcodeWrap: {
    alignSelf: "stretch",
    alignItems: "center",
    backgroundColor: C.white,
    marginTop: 9,
    padding: 8,
    borderRadius: 10,
  },
  empty: {
    alignItems: "center",
    backgroundColor: C.white,
    padding: 28,
    borderRadius: 18,
    gap: 8,
  },
  emptyTitle: { color: C.navy, fontSize: 17, fontWeight: "900" },
  emptyText: { color: C.muted, textAlign: "center", lineHeight: 20 },
  scanner: { flex: 1, backgroundColor: "#000" },
  scannerOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 70,
    paddingBottom: 50,
  },
  scannerTitle: {
    color: C.white,
    fontSize: 17,
    fontWeight: "900",
    backgroundColor: "rgba(0,0,0,.55)",
    padding: 14,
    borderRadius: 14,
  },
  scanFeedback: {
    color: C.white,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    backgroundColor: "rgba(0,0,0,.72)",
    marginHorizontal: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  closeScanner: {
    minWidth: 140,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: C.blue,
    alignItems: "center",
    justifyContent: "center",
  },
});
