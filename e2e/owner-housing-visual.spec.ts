import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";

async function fixtures(page:Page,context:BrowserContext,role="owner") {
  const user={id:"11111111-1111-4111-8111-111111111111",role,firstName:"Camille",email:"owner@example.test"};
  const token=await encode({secret:"traveler-stays-fixture-secret",salt:"authjs.session-token",token:{...user,sub:user.id},maxAge:3600});
  await context.addCookies([{name:"authjs.session-token",value:token,domain:"127.0.0.1",path:"/",httpOnly:true}]);
  const state={mode:"ready",calls:[] as string[],errors:[] as string[],stayMode:"empty"};
  page.on("pageerror",error=>state.errors.push(error.message));
  await context.route("**/api/**",async route=>{
    const path=new URL(route.request().url()).pathname;let json:unknown={items:[]};
    if(route.request().method()!=="GET")state.calls.push(path);
    if(path==="/api/auth/session")json={user,expires:"2099-01-01T00:00:00Z"};
    else if(path==="/api/profiles/current")json=user;
    else if(path==="/api/housing"){
      if(state.mode==="error")return route.fulfill({status:500,json:{error:"Indisponible"}});
      if(state.mode==="loading")await new Promise(resolve=>setTimeout(resolve,1800));
      json=state.mode==="empty"?[]:[{id:1,nom_logement:"Villa Horizon",ville:"Le Barcarès",statut:"pret",photo_principale:"/images/generated/dashboard/dashboard-header-bandeau.png",infos:{capacite:4,equipements:["Wifi"],description:"Maison lumineuse près de la mer."}},{id:2,nom_logement:"Mas des Oliviers",ville:"Perpignan",statut:"draft",infos:{capacite:2}}];
    }else if(path==="/api/service-requests")json={items:[{property_housing_id:1,selected_concierge_name:"Conciergerie Horizon",selected_concierge_profile_id:"concierge-1"}]};
    else if(path==="/api/owner/reservations"){
      if(state.stayMode==="error")return route.fulfill({status:503,json:{}});
      if(state.stayMode==="loading")await new Promise(resolve=>setTimeout(resolve,3000));
      json={reservations:state.stayMode==="ready"?[{property_id:1,status:"confirmed",check_in_at:"2099-01-01T14:00:00Z",check_out_at:"2099-01-03T10:00:00Z"}]:[]};
    }
    else if(path.startsWith("/api/profiles/public/"))json={profile:{display_name:"Conciergerie Horizon"}};
    else if(["/api/invoices","/api/quotes","/api/missions","/api/reviews"].includes(path))json=[];
    await route.fulfill({json});
  });return state;
}

test("logements : recherche, corrections, liens et trois formats",async({page,context})=>{
  const state=await fixtures(page,context);await page.goto("/dashboard/owner/logements");
  await expect(page.getByRole("heading",{name:"Villa Horizon",exact:true})).toBeVisible();
  await expect(page.getByRole("region",{name:"Tous les logements"})).toBeVisible();
  await expect(page.getByText("Fiche complète",{exact:true})).toBeVisible();
  await expect(page.getByText("4 points à compléter",{exact:true})).toBeVisible();
  await expect(page.getByText("Photo principale · Équipements · Description · Publication")).toBeVisible();
  const register = page.getByRole("region", { name: "Tous les logements" });
  const completeLink = register.getByRole("link", { name: "Voir le logement : Villa Horizon" });
  const incompleteLink = register.getByRole("link", { name: "Voir le logement : Mas des Oliviers" });
  const correctionLink = register.getByRole("link", { name: "Corriger la fiche : Mas des Oliviers" });
  await expect(completeLink).toHaveAttribute("href", "/dashboard/owner/logements/1");
  await expect(incompleteLink).toHaveAttribute("href", "/dashboard/owner/logements/2");
  await expect(correctionLink).toHaveAttribute("href", "/dashboard/owner/logements/2?tab=synthese#photos");
  const addCard = register.getByRole("link", { name: "Ajouter un logement", exact: true });
  const addHref = "/dashboard/owner/logements/create";
  await expect(addCard).toHaveAttribute("href", addHref);
  await expect(page.getByRole("main").getByRole("link", { name: "Ajouter un logement", exact: true })).toHaveCount(1);
  const sidebar = page.locator('aside[aria-label="Sidebar"]');
  for(const [width,height] of [[1440,1000],[768,720],[390,650]]){
    await page.setViewportSize({width,height});await page.evaluate(()=>window.scrollTo(0,0));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await expect(sidebar).toHaveCount(1);
    await expect(addCard).toBeVisible();
    const addBox = await addCard.boundingBox();
    const lastHousingBox = await register.getByRole("article").last().boundingBox();
    expect(addBox!.y).toBeGreaterThanOrEqual(lastHousingBox!.y + lastHousingBox!.height);
    if (width === 1440) {
      await expect(sidebar.getByRole("link", { name: "Ajouter un logement", exact: true })).toHaveAttribute("href", addHref);
      const completeBox = await completeLink.boundingBox();
      const incompleteBox = await incompleteLink.boundingBox();
      expect(Math.abs(completeBox!.y - incompleteBox!.y)).toBeLessThan(1);
      await page.screenshot({path:"test-results/owner-housing-desktop-top.png"});
      const upcomingHeading = page.getByRole("heading", { name: "Prochains séjours" });
      await upcomingHeading.scrollIntoViewIfNeeded();
      await expect(upcomingHeading).toBeInViewport();
      await expect(sidebar).toHaveCount(1);
      await page.screenshot({path:"test-results/owner-housing-desktop-scroll.png"});
      await page.evaluate(()=>window.scrollTo(0,0));
    }
    await page.screenshot({path:`test-results/owner-housing-${width}.png`,fullPage:true});
  }
  await incompleteLink.focus();
  await page.keyboard.press("Tab");
  await expect(correctionLink).toBeFocused();
  expect(await correctionLink.evaluate(link => getComputedStyle(link).outlineStyle)).not.toBe("none");
  await correctionLink.click({ trial: true });
  await page.keyboard.press("Tab");
  await expect(addCard).toBeFocused();
  expect(await addCard.evaluate(link => getComputedStyle(link).outlineStyle)).not.toBe("none");
  await page.getByLabel("Rechercher un logement",{exact:true}).fill("Perpignan");
  await expect(page.getByRole("heading",{name:"Villa Horizon",exact:true})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"Mas des Oliviers",exact:true})).toBeVisible();
  const search = page.getByRole("textbox", { name: "Rechercher un logement" });
  for (const city of ["LE BARCARÈS", "le barcares"]) {
    await search.fill(city);
    await expect(page.getByText("1 logement affiché",{exact:true})).toBeVisible();
    await expect(page.getByRole("heading",{name:"Villa Horizon",exact:true})).toBeVisible();
  }
  await search.fill("Adresse inconnue");
  await expect(page.getByRole("heading", { name: "Aucun résultat pour cette recherche" })).toBeVisible();
  await page.getByRole("button", { name: "Réinitialiser la recherche" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(page.getByRole("heading", { name: "Villa Horizon", exact: true })).toBeVisible();
  await page.getByRole("link",{name:"À revoir (1)",exact:true}).click();
  await expect(page).toHaveURL(/filter=review/);
  await search.fill("barcares");
  await expect(page.getByText("0 logement affiché",{exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Aucun résultat pour cette recherche"})).toBeVisible();
  await search.fill("");
  const registerLink=page.getByRole("link",{name:"Voir le registre"});
  await registerLink.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading",{name:"Tous les logements"})).toBeFocused();
  await expect(page.getByRole("link", { name: "À revoir (1)", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading",{name:"Villa Horizon",exact:true})).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Corriger",exact:true})).toHaveAttribute("href","/dashboard/owner/logements/2?tab=synthese#photos");
  await expect(addCard).toHaveCount(0);
  expect(state.calls).toEqual([]);expect(state.errors).toEqual([]);
});

test("logements : chargement, erreur, reprise et vide",async({page,context})=>{
  const state=await fixtures(page,context);state.mode="loading";
  await page.goto("/dashboard/owner/logements");
  await expect(page.getByText("Chargement des logements…",{exact:true})).toBeVisible();
  await expect(page.getByText(/logements? affichés?/)).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"Villa Horizon",exact:true})).toBeVisible();
  state.mode="error";await page.reload();
  await expect(page.getByRole("alert").filter({hasText:"Impossible de charger les logements"})).toBeVisible();
  state.mode="empty";await page.getByRole("button",{name:"Réessayer",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Commencez votre parc",exact:true})).toBeVisible();
  await expect(page.getByRole("region", { name: "Tous les logements" })).toHaveCount(0);
  await expect(page.getByRole("region",{name:"Commencez votre parc"}).getByRole("link",{name:"Ajouter mon premier logement",exact:true})).toHaveAttribute("href","/dashboard/owner/logements/create");
  expect(state.calls).toEqual([]);expect(state.errors).toEqual([]);
});

test("logements : présentation conciergerie conservée",async({page,context})=>{
  const state=await fixtures(page,context,"concierge");
  await page.goto("/dashboard/concierge/logements");
  await expect(page.getByRole("heading",{name:"Villa Horizon",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Des logements prêts pour chaque séjour",exact:true})).toHaveCount(0);
  expect(state.calls).toEqual([]);expect(state.errors).toEqual([]);
});

test("séjours : chargement, résultat, indisponibilité et reprise",async({page,context})=>{
  const state=await fixtures(page,context);
  state.stayMode="loading";
  await page.goto("/dashboard/owner/logements");
  const rail=page.getByRole("region",{name:"Prochains séjours"});
  await expect(rail.getByRole("status",{name:"Chargement des prochains séjours"})).toBeVisible();
  await expect(rail.getByText("Aucun séjour à venir dans les résultats")).toBeVisible();
  state.stayMode="error";
  await page.reload();
  await expect(rail.getByText("Les dates des séjours sont indisponibles.")).toBeVisible();
  state.stayMode="ready";
  await rail.getByRole("button",{name:"Réessayer les séjours"}).click();
  await expect(rail.getByRole("link",{name:/Villa Horizon/})).toBeVisible();
  expect(state.calls).toEqual([]);
});
