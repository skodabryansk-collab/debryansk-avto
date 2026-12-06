import assert from "node:assert/strict";
import {
  enrichVehicleTagData,
  extractVehicleTagGearbox,
  loadVehicleTagSpecRecords,
  normalizeVehicleTagBodyType,
  parseVehicleSpecCsv,
} from "./vehicle-tag-enrichment";

const csv = [
  "source_brand_label,model,model_year,production_year,trim_name_ru,trim_name_en,variant_key,scope,spec_key,label_ru,value,unit,source_file,page,notes",
  'HAVAL,H7,2026,2026,Премиум,Premium,,trim,transmission,Коробка передач,7DCT,,source.pdf,1,',
  'HAVAL,H7,2026,2026,Премиум,Premium,,trim,drive_type,Тип привода,Полный привод,,source.pdf,1,',
  'HAVAL,H7,2026,2026,Премиум,Premium,,trim,fuel_type,Тип топлива,АИ-95,,source.pdf,1,',
  'HAVAL,H7,2026,2026,Премиум,Premium,,trim,engine_displacement,Рабочий объём,1998,см³,source.pdf,1,',
  'HAVAL,H7,2026,2026,Премиум,Premium,,trim,max_power_hp,Максимальная мощность,200,л.с.,source.pdf,1,',
  'HAVAL,H7,2026,2026,,,,model,dimensions_l_w_h,Длина × ширина × высота,"4700 × 1900 × 1700",мм,source.pdf,1,',
  'HAVAL,H7,2025,2025,Премиум,Premium,,trim,transmission,Коробка передач,6MT,,old-source.pdf,1,',
].join("\n");

const records = parseVehicleSpecCsv(csv);
assert.equal(records.length, 7);
assert.equal(records.at(-1)?.value, "6MT");
assert.equal(normalizeVehicleTagBodyType("off"), "");
assert.equal(normalizeVehicleTagBodyType(" 5-дверный универсал "), "5-дверный универсал");
assert.equal(extractVehicleTagGearbox("1.5 AMT (143 л.с.)", null), "AMT");
assert.equal(extractVehicleTagGearbox("2.0 AT (249 л.с.) 4WD", null), "AT");
assert.equal(extractVehicleTagGearbox("1.6 7DCT (186 л.с.)", null), "7DCT");

const activeRows = [{
  complectation: "Премиум",
  modification: null,
  fuelType: null,
  engineVolume: null,
  enginePower: null,
  driveType: null,
  bodyType: null,
}];

const enriched = enrichVehicleTagData({
  records,
  brand: "Haval",
  model: "H7",
  year: 2026,
  variants: [{ name: "Премиум", engine: "", gearbox: "", drive: "" }],
  activeRows,
  activeSpecs: [],
});

assert.deepEqual(enriched.variants[0], {
  name: "Премиум",
  engine: "АИ-95 · 2,0 л · 200 л.с.",
  gearbox: "7DCT",
  drive: "Полный привод",
});
assert.ok(enriched.specs.some(spec => spec.label === "Длина × ширина × высота" && spec.value === "4700 × 1900 × 1700 мм"));
assert.ok(!enriched.specs.some(spec => spec.value.includes("6MT")));

const bodyTypeSupplement = enrichVehicleTagData({
  records: [
    ...records,
    {
      source_brand_label: "HAVAL",
      model: "H7",
      model_year: "2026",
      production_year: "2026",
      trim_name_ru: "",
      scope: "model",
      spec_key: "body_type",
      label_ru: "Тип кузова",
      value: "5-дверный внедорожник",
      unit: "",
    },
  ],
  brand: "Haval",
  model: "H7",
  year: 2026,
  variants: [{ name: "Премиум", engine: "", gearbox: "", drive: "" }],
  activeRows: [{ ...activeRows[0]!, bodyType: "off" }],
  activeSpecs: [],
});
assert.ok(bodyTypeSupplement.specs.some(
  spec => spec.label === "Тип кузова" && spec.value === "5-дверный внедорожник",
));

const authoritative = enrichVehicleTagData({
  records,
  brand: "HAVAL",
  model: "H7",
  year: 2026,
  variants: [{ name: "Премиум", engine: "2.0T · 200 л.с.", gearbox: "8AT", drive: "4WD" }],
  activeRows: [{
    ...activeRows[0]!,
    fuelType: "Бензин",
    engineVolume: 2,
    enginePower: 245,
    driveType: "Передний привод",
    modification: "2.0T 8AT",
  }],
  activeSpecs: [
    { label: "Двигатели", value: "2.0T · 245 л.с." },
    { label: "Коробки передач", value: "8AT" },
    { label: "Привод", value: "Передний привод" },
  ],
});

assert.deepEqual(authoritative.variants[0], {
  name: "Премиум",
  engine: "2.0T · 200 л.с.",
  gearbox: "8AT",
  drive: "4WD",
});
assert.equal(authoritative.specs.find(spec => spec.label === "Коробки передач")?.value, "8AT");
assert.ok(!authoritative.specs.some(spec => spec.label === "Максимальная мощность"));
assert.ok(!authoritative.specs.some(spec => spec.label === "Тип топлива"));

const yearFallbackRecords = parseVehicleSpecCsv([
  "source_brand_label,model,model_year,production_year,trim_name_ru,trim_name_en,variant_key,scope,spec_key,label_ru,value,unit,source_file,page,notes",
  "HAVAL,H7,,,,,,model,transmission,Коробка передач,8AT,,source.pdf,1,",
  "HAVAL,H7,,,,,,model,drive_type,Тип привода,Передний привод,,source.pdf,1,",
  "HAVAL,H7,2026,2026,,,,model,transmission,Коробка передач,7DCT,,updated-source.pdf,1,",
].join("\n"));
const yearFallback = enrichVehicleTagData({
  records: yearFallbackRecords,
  brand: "Haval",
  model: "H7",
  year: 2026,
  variants: [{ name: "H7", engine: "", gearbox: "AMT", drive: "" }],
  activeRows: [{
    complectation: null,
    modification: "2.0 AMT",
    fuelType: null,
    engineVolume: 2,
    enginePower: null,
    driveType: null,
    bodyType: null,
  }],
  activeSpecs: [],
});
assert.equal(yearFallback.variants[0]?.gearbox, "7DCT");
assert.ok(yearFallback.specs.some(spec => spec.label === "Тип привода" && spec.value === "Передний привод"));

const productionRecords = loadVehicleTagSpecRecords();
assert.ok(productionRecords.length > 1_000);

function enrichProductionGearbox(input: {
  brand: string;
  model: string;
  year: number;
  complectation: string | null;
  modification: string;
  engineVolume?: number;
  enginePower?: number;
  driveType?: string;
}): string {
  const gearbox = extractVehicleTagGearbox(input.modification, input.complectation);
  const result = enrichVehicleTagData({
    records: productionRecords,
    brand: input.brand,
    model: input.model,
    year: input.year,
    variants: [{ name: input.complectation ?? input.model, engine: "", gearbox, drive: input.driveType ?? "" }],
    activeRows: [{
      complectation: input.complectation,
      modification: input.modification,
      fuelType: null,
      engineVolume: input.engineVolume ?? null,
      enginePower: input.enginePower ?? null,
      driveType: input.driveType ?? null,
      bodyType: null,
    }],
    activeSpecs: [
      { label: "Коробки передач", value: gearbox },
      ...(input.driveType ? [{ label: "Привод", value: input.driveType }] : []),
    ],
  });
  return result.variants[0]?.gearbox ?? "";
}

assert.equal(enrichProductionGearbox({
  brand: "Jeland",
  model: "J6",
  year: 2026,
  complectation: "Комфорт",
  modification: "1.5 AMT (147 л.с.)",
  engineVolume: 1.5,
  enginePower: 147,
  driveType: "Передний привод",
}), "6-ступенчатый робот с двойным сцеплением");
assert.equal(enrichProductionGearbox({
  brand: "Jeland",
  model: "J6",
  year: 2026,
  complectation: "Комфорт",
  modification: "1.6 AMT (150 л.с.) 4WD",
  engineVolume: 1.6,
  enginePower: 150,
  driveType: "Полный привод",
}), "7-ступенчатый робот с двойным сцеплением");
assert.equal(enrichProductionGearbox({
  brand: "Omoda",
  model: "C5",
  year: 2026,
  complectation: "Стиль",
  modification: "1.5 AMT (147 л.с.)",
  engineVolume: 1.5,
  enginePower: 147,
  driveType: "Передний привод",
}), "6-ступенчатый робот");
assert.equal(enrichProductionGearbox({
  brand: "Omoda",
  model: "C5",
  year: 2026,
  complectation: "Стиль",
  modification: "1.5 AMT (147 л.с.) 4WD",
  engineVolume: 1.5,
  enginePower: 147,
  driveType: "Полный привод",
}), "7-ступенчатый робот");
assert.equal(enrichProductionGearbox({
  brand: "Haval City",
  model: "M6",
  year: 2026,
  complectation: null,
  modification: "1.5 MT (143 л.с.)",
  engineVolume: 1.5,
  enginePower: 143,
  driveType: "Передний привод",
}), "6-ступенчатая механическая");
assert.equal(enrichProductionGearbox({
  brand: "Haval Pro",
  model: "Jolion",
  year: 2026,
  complectation: "Комфорт",
  modification: "1.5 MT (143 л.с.)",
  engineVolume: 1.5,
  enginePower: 143,
  driveType: "Передний привод",
}), "6-ступенчатая механическая");
assert.equal(enrichProductionGearbox({
  brand: "Haval City",
  model: "Poer",
  year: 2026,
  complectation: "Комфорт",
  modification: "2.0 MT (218 л.с.) 4WD",
  engineVolume: 2,
  enginePower: 218,
  driveType: "Полный привод",
}), "6-ступенчатая механическая");
assert.equal(enrichProductionGearbox({
  brand: "Haval City",
  model: "Poer",
  year: 2026,
  complectation: "Премиум",
  modification: "2.0 AT (218 л.с.) 4WD",
  engineVolume: 2,
  enginePower: 218,
  driveType: "Полный привод",
}), "8-ступенчатая гидромеханическая автоматическая");
assert.equal(enrichProductionGearbox({
  brand: "Haval City",
  model: "Poer",
  year: 2026,
  complectation: "Премиум",
  modification: "2.4d AT (184 л.с.) 4WD",
  engineVolume: 2.4,
  enginePower: 184,
  driveType: "Полный привод",
}), "9-ступенчатая гидромеханическая автоматическая");
assert.equal(enrichProductionGearbox({
  brand: "Chery",
  model: "Arrizo 8",
  year: 2025,
  complectation: "Ultimate",
  modification: "1.6 AMT (186 л.с.)",
  engineVolume: 1.6,
  enginePower: 186,
  driveType: "Передний привод",
}), "7-ступенчатый робот DCT7");
assert.equal(enrichProductionGearbox({
  brand: "Chery",
  model: "Tiggo 9",
  year: 2025,
  complectation: "Прайм / Prime",
  modification: "2.0 AT (249 л.с.) 4WD",
  engineVolume: 2,
  enginePower: 249,
  driveType: "Полный привод",
}), "8-ступенчатая автоматическая AT8");
assert.equal(enrichProductionGearbox({
  brand: "Jaecoo",
  model: "J7",
  year: 2025,
  complectation: "Комфорт",
  modification: "1.6 AMT (186 л.с.) 4WD",
  engineVolume: 1.6,
  enginePower: 186,
  driveType: "Полный привод",
}), "7-ступенчатый робот");
assert.equal(enrichProductionGearbox({
  brand: "Jetour",
  model: "T1",
  year: 2026,
  complectation: "Премиум",
  modification: "1.5hyb AT (347 л.с.)",
  engineVolume: 1.5,
  enginePower: 347,
  driveType: "Передний привод",
}), "Одноступенчатая трансмиссия с автоматическим управлением");
assert.equal(enrichProductionGearbox({
  brand: "Jetour",
  model: "T1",
  year: 2026,
  complectation: "Премиум",
  modification: "2.0 AT (245 л.с.) 4WD",
  engineVolume: 2,
  enginePower: 245,
  driveType: "Полный привод",
}), "8-ступенчатая гидромеханическая автоматическая");
assert.equal(enrichProductionGearbox({
  brand: "Jetour",
  model: "T2",
  year: 2026,
  complectation: "Премиум",
  modification: "2.0 AT (245 л.с.) 4WD",
  engineVolume: 2,
  enginePower: 245,
  driveType: "Полный привод",
}), "8-ступенчатая гидромеханическая автоматическая");
assert.equal(enrichProductionGearbox({
  brand: "Jetour",
  model: "T2",
  year: 2026,
  complectation: "Престиж",
  modification: "2.0 AMT (245 л.с.) 4WD",
  engineVolume: 2,
  enginePower: 245,
  driveType: "Полный привод",
}), "7-ступенчатый робот с двойным сцеплением в масляной ванне");
assert.equal(enrichProductionGearbox({
  brand: "Jetour",
  model: "X70+",
  year: 2026,
  complectation: "Престиж",
  modification: "1.6 AMT (190 л.с.)",
  engineVolume: 1.6,
  enginePower: 190,
  driveType: "Передний привод",
}), "7-ступенчатый робот с двойным сцеплением в масляной ванне");
assert.equal(enrichProductionGearbox({
  brand: "Tenet",
  model: "A8",
  year: 2026,
  complectation: "Прайм",
  modification: "1.6 AMT (150 л.с.)",
  engineVolume: 1.6,
  enginePower: 150,
  driveType: "Передний привод",
}), "7-ступенчатый робот DCT7");
assert.equal(enrichProductionGearbox({
  brand: "Tenet",
  model: "A8",
  year: 2026,
  complectation: "Ультра",
  modification: "2.0 AT (197 л.с.)",
  engineVolume: 2,
  enginePower: 197,
  driveType: "Передний привод",
}), "8-ступенчатая автоматическая AT8");
assert.equal(enrichProductionGearbox({
  brand: "Tenet",
  model: "T8",
  year: 2026,
  complectation: null,
  modification: "2.0 AMT (197 л.с.) 4WD",
  engineVolume: 2,
  enginePower: 197,
  driveType: "Полный привод",
}), "7-ступенчатый робот DCT7");
assert.equal(enrichProductionGearbox({
  brand: "Haval City",
  model: "Jolion",
  year: 2026,
  complectation: "Оптимум",
  modification: "1.5 AMT (143 л.с.)",
  engineVolume: 1.5,
  enginePower: 143,
  driveType: "Передний привод",
}), "AMT");

const actualH3 = enrichVehicleTagData({
  records: productionRecords,
  brand: "Haval Pro",
  model: "H3",
  year: 2026,
  variants: [{
    name: "Премиум",
    engine: "1,5 л · 177 л.с.",
    gearbox: extractVehicleTagGearbox("1.5 AMT (177 л.с.) 4WD", "Премиум"),
    drive: "4WD",
  }],
  activeRows: [{
    complectation: "Премиум",
    modification: "1.5 AMT (177 л.с.) 4WD",
    fuelType: null,
    engineVolume: 1.5,
    enginePower: 177,
    driveType: "4WD",
    bodyType: null,
  }],
  activeSpecs: [
    { label: "Двигатели", value: "1,5 л · 177 л.с." },
    { label: "Коробки передач", value: "5 AMT" },
    { label: "Привод", value: "4WD" },
  ],
});
assert.equal(actualH3.variants[0]?.gearbox, "7-ступенчатый робот с двойным мокрым сцеплением");
assert.equal(
  actualH3.specs.find(spec => spec.label === "Коробки передач")?.value,
  "7-ступенчатый робот с двойным мокрым сцеплением",
);

const actualH9 = enrichVehicleTagData({
  records: productionRecords,
  brand: "Haval",
  model: "H9",
  year: 2026,
  variants: [{ name: "Премиум", engine: "", gearbox: "", drive: "" }],
  activeRows: [{
    complectation: "Премиум",
    modification: null,
    fuelType: null,
    engineVolume: null,
    enginePower: null,
    driveType: null,
    bodyType: null,
  }],
  activeSpecs: [],
});
assert.ok(actualH9.variants[0]?.engine);
assert.ok(actualH9.variants[0]?.gearbox);
assert.ok(actualH9.variants[0]?.drive);
assert.ok(actualH9.specs.some(spec => spec.label === "Длина × ширина × высота"));

const actualF7x = enrichVehicleTagData({
  records: productionRecords,
  brand: "Haval City",
  model: "F7X",
  year: 2026,
  variants: [{ name: "Техно +", engine: "2,0 л · 231 л.с.", gearbox: "AMT", drive: "Полный" }],
  activeRows: [{
    complectation: "Техно +",
    modification: null,
    fuelType: "Бензин",
    engineVolume: 2,
    enginePower: 231,
    driveType: "Полный",
    bodyType: null,
  }],
  activeSpecs: [
    { label: "Двигатели", value: "2,0 л · 231 л.с." },
    { label: "Коробки передач", value: "AMT" },
    { label: "Привод", value: "Полный" },
  ],
});
assert.equal(actualF7x.specs.length, 8);
assert.ok(actualF7x.specs.some(spec => spec.label === "Длина × ширина × высота"));
assert.ok(actualF7x.specs.some(spec => spec.label === "Максимальный крутящий момент"));
assert.equal(actualF7x.specs.filter(spec => /коробк.*передач/i.test(spec.label)).length, 1);
assert.equal(actualF7x.variants[0]?.gearbox, "7-ступенчатый робот с двойным мокрым сцеплением");

const actualM6 = enrichVehicleTagData({
  records: productionRecords,
  brand: "Haval City",
  model: "M6",
  year: 2026,
  variants: [{ name: "Оптимум (2026)", engine: "1,5 л · 143 л.с.", gearbox: "AMT", drive: "Передний" }],
  activeRows: [{
    complectation: "Оптимум (2026)",
    modification: null,
    fuelType: null,
    engineVolume: 1.5,
    enginePower: 143,
    driveType: "Передний",
    bodyType: null,
  }],
  activeSpecs: [
    { label: "Двигатели", value: "1,5 л · 143 л.с." },
    { label: "Коробки передач", value: "AMT" },
    { label: "Привод", value: "Передний" },
  ],
});
assert.equal(actualM6.specs.length, 8);
assert.ok(actualM6.specs.some(spec => spec.label === "Длина × ширина × высота"));
assert.ok(!actualM6.specs.some(spec => /\b[056]\s*AMT\b/i.test(spec.value)));

assert.throws(() => parseVehicleSpecCsv("missing,headers\n1,2"), /missing required columns/i);
process.stdout.write("Vehicle tag enrichment tests passed\n");
