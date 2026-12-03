import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from "react-native";

import { ScreenContainer } from "@/components/screen-container";

const C = {
  navy: "#0B1F3A",
  navy2: "#16335C",
  blue: "#2F78C9",
  blueSoft: "#EAF3FC",
  green: "#178A5A",
  greenSoft: "#E7F6EF",
  bg: "#F4F6FA",
  white: "#FFFFFF",
  text: "#10253F",
  muted: "#68768A",
  border: "#E1E7F0",
};

const COMPANY = "Suly Technologies";
const VERSION = "1.0.46";

type Product = {
  title: string;
  desc: string;
  icon: ImageSourcePropType;
  accent: string;
  soft: string;
  features: string[];
  route: "/apsher" | "/mazraaty";
};

const PRODUCTS: Product[] = [
  {
    title: "أبشر",
    desc: "سجّل أدواتك ومنتجاتك في أقسام وصناديق، وتابع الكميات والاستهلاك.",
    icon: require("@/assets/images/icon.png"),
    accent: C.blue,
    soft: C.blueSoft,
    features: ["باركود", "صناديق", "استهلاك"],
    route: "/apsher",
  },
  {
    title: "مزرعتي",
    desc: "نظّم أقسام المزرعة وعناصرها وملاحظاتك الصوتية في مكان واحد.",
    icon: require("@/assets/images/mazraaty-icon.png"),
    accent: C.green,
    soft: C.greenSoft,
    features: ["أقسام", "عناصر", "صوت"],
    route: "/mazraaty",
  },
];

function ProductCard({ item, onPress }: { item: Product; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardTop}>
        <Image source={item.icon} style={styles.cardIcon} />
        <View style={styles.cardCopy}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          <Text style={styles.cardDesc}>{item.desc}</Text>
        </View>
      </View>
      <View style={styles.cardBottom}>
        <View style={styles.chips}>
          {item.features.map((f) => (
            <View key={f} style={[styles.chip, { backgroundColor: item.soft }]}>
              <Text style={[styles.chipText, { color: item.accent }]}>{f}</Text>
            </View>
          ))}
        </View>
        <View style={[styles.openBtn, { backgroundColor: item.accent }]}>
          <Text style={styles.openText}>فتح</Text>
          <Ionicons name="chevron-back" size={16} color={C.white} />
        </View>
      </View>
    </Pressable>
  );
}

export default function LauncherScreen() {
  const router = useRouter();

  return (
    <ScreenContainer edges={["left", "right", "bottom"]} style={styles.root} containerClassName="bg-background">
      <View style={styles.scroll}>
        <View style={styles.hero}>
          <View style={styles.brandRow}>
            <View style={styles.logoWrap}>
              <Image source={require("@/assets/images/super-notes-icon.png")} style={styles.logo} />
            </View>
            <View style={styles.brandCopy}>
              <Text style={styles.company}>{COMPANY}</Text>
              <Text style={styles.appName}>Super Notes</Text>
            </View>
          </View>
          <Text style={styles.welcome}>أهلاً بك</Text>
          <Text style={styles.heroText}>
            منظومتان جاهزتان للعمل بدون إنترنت. اختر ما تريد البدء به.
          </Text>
          <View style={styles.badges}>
            <View style={styles.badge}>
              <Ionicons name="cloud-offline-outline" size={14} color={C.white} />
              <Text style={styles.badgeText}>يعمل بدون إنترنت</Text>
            </View>
            <View style={styles.badge}>
              <Ionicons name="shield-checkmark-outline" size={14} color={C.white} />
              <Text style={styles.badgeText}>بياناتك على جهازك</Text>
            </View>
          </View>
        </View>

        <View style={styles.list}>
          <Text style={styles.sectionLabel}>المنظومات</Text>
          {PRODUCTS.map((p) => (
            <ProductCard key={p.route} item={p} onPress={() => router.push(p.route)} />
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.developer}>من تطوير شركة {COMPANY}</Text>
          <Text style={styles.version}>الإصدار {VERSION}</Text>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1, width: "100%", maxWidth: 720, alignSelf: "center" },
  hero: {
    backgroundColor: C.navy,
    paddingTop: 44,
    paddingHorizontal: 22,
    paddingBottom: 34,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    gap: 10,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
  logoWrap: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: { width: 40, height: 40, borderRadius: 12 },
  brandCopy: { flex: 1, gap: 1 },
  company: { color: "#9DB4D3", fontSize: 12, fontWeight: "700", textAlign: "right", letterSpacing: 0.4 },
  appName: { color: C.white, fontSize: 20, fontWeight: "900", textAlign: "right" },
  welcome: { color: C.white, fontSize: 28, fontWeight: "900", textAlign: "right" },
  heroText: { color: "#C9D6E8", fontSize: 14, lineHeight: 22, textAlign: "right" },
  badges: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 6 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.navy2,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  badgeText: { color: C.white, fontSize: 11, fontWeight: "700" },

  list: { flex: 1, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6, gap: 12 },
  sectionLabel: { color: C.text, fontSize: 17, fontWeight: "900", textAlign: "right", marginBottom: 2 },
  card: {
    backgroundColor: C.white,
    borderRadius: 24,
    flex: 1,
    justifyContent: "space-between",
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: C.border,
    shadowColor: "#10253F",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  cardPressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  cardTop: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14 },
  cardIcon: { width: 96, height: 96, borderRadius: 28 },
  cardCopy: { flex: 1, gap: 4 },
  cardTitle: { color: C.text, fontSize: 24, fontWeight: "900", textAlign: "right" },
  cardDesc: { color: C.muted, fontSize: 13, lineHeight: 20, textAlign: "right" },
  cardBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chips: { flexDirection: "row", gap: 6, flexWrap: "wrap", flex: 1 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  chipText: { fontSize: 11, fontWeight: "800" },
  openBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 14,
  },
  openText: { color: C.white, fontSize: 14, fontWeight: "800" },

  footer: { alignItems: "center", paddingTop: 8, paddingBottom: 6, gap: 2 },
  developer: { color: C.text, fontSize: 12, fontWeight: "800" },
  version: { color: C.muted, fontSize: 11 },
});
