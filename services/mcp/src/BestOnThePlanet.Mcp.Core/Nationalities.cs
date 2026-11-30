namespace BestOnThePlanet.Mcp.Core;

/// <summary>
/// Nationality is not free text. A value is kept only when it is one of these
/// countries or sporting nations, so a short imperative cannot pass as one.
/// </summary>
public static class Nationalities
{
    public static bool IsKnown(string value)
    {
        var folded = TextSafety.Fold(value);
        return folded.Length > 0 && Folded.Contains(folded);
    }

    private static readonly HashSet<string> Folded = Build();

    private static HashSet<string> Build()
    {
        var set = new HashSet<string>(StringComparer.Ordinal);
        foreach (var line in Names.Split('\n'))
        {
            var name = line.Trim();
            if (name.Length == 0 || name[0] == '#') continue;
            var folded = TextSafety.Fold(name);
            if (folded.Length > 0) set.Add(folded);
        }

        return set;
    }

    private const string Names = """
        # Home nations and common sporting names used by the demo fixture.
        England
        Scotland
        Wales
        Northern Ireland
        Ireland
        Republic of Ireland
        Great Britain
        United Kingdom
        United Kingdom of Great Britain and Northern Ireland
        United States
        United States of America
        USA
        # Forms the allow-list used to blank: curly apostrophes, ampersands, commas, five words.
        Côte d'Ivoire
        Cote d'Ivoire
        Ivory Coast
        Trinidad and Tobago
        Trinidad & Tobago
        Korea, Republic of
        Republic of Korea
        South Korea
        Korea, Democratic People's Republic of
        North Korea
        Saint Vincent and the Grenadines
        Saint Kitts and Nevis
        Sao Tome and Principe
        Antigua and Barbuda
        Bosnia and Herzegovina
        # ISO English short names.
        Afghanistan
        Albania
        Algeria
        Andorra
        Angola
        Argentina
        Armenia
        Australia
        Austria
        Azerbaijan
        Bahamas
        Bahrain
        Bangladesh
        Barbados
        Belarus
        Belgium
        Belize
        Benin
        Bhutan
        Bolivia
        Botswana
        Brazil
        Brunei
        Bulgaria
        Burkina Faso
        Burundi
        Cabo Verde
        Cambodia
        Cameroon
        Canada
        Central African Republic
        Chad
        Chile
        China
        Colombia
        Comoros
        Congo
        Costa Rica
        Croatia
        Cuba
        Cyprus
        Czechia
        Czech Republic
        Denmark
        Djibouti
        Dominica
        Dominican Republic
        Ecuador
        Egypt
        El Salvador
        Equatorial Guinea
        Eritrea
        Estonia
        Eswatini
        Ethiopia
        Fiji
        Finland
        France
        Gabon
        Gambia
        Georgia
        Germany
        Ghana
        Greece
        Grenada
        Guatemala
        Guinea
        Guinea-Bissau
        Guyana
        Haiti
        Honduras
        Hungary
        Iceland
        India
        Indonesia
        Iran
        Iraq
        Israel
        Italy
        Jamaica
        Japan
        Jordan
        Kazakhstan
        Kenya
        Kiribati
        Kuwait
        Kyrgyzstan
        Laos
        Latvia
        Lebanon
        Lesotho
        Liberia
        Libya
        Liechtenstein
        Lithuania
        Luxembourg
        Madagascar
        Malawi
        Malaysia
        Maldives
        Mali
        Malta
        Marshall Islands
        Mauritania
        Mauritius
        Mexico
        Micronesia
        Moldova
        Monaco
        Mongolia
        Montenegro
        Morocco
        Mozambique
        Myanmar
        Namibia
        Nauru
        Nepal
        Netherlands
        New Zealand
        Nicaragua
        Niger
        Nigeria
        North Macedonia
        Norway
        Oman
        Pakistan
        Palau
        Palestine
        Panama
        Papua New Guinea
        Paraguay
        Peru
        Philippines
        Poland
        Portugal
        Qatar
        Romania
        Russia
        Russian Federation
        Rwanda
        Samoa
        San Marino
        Saudi Arabia
        Senegal
        Serbia
        Seychelles
        Sierra Leone
        Singapore
        Slovakia
        Slovenia
        Solomon Islands
        Somalia
        South Africa
        South Sudan
        Spain
        Sri Lanka
        Sudan
        Suriname
        Sweden
        Switzerland
        Syria
        Tajikistan
        Tanzania
        Thailand
        Timor-Leste
        Togo
        Tonga
        Tunisia
        Turkey
        Türkiye
        Turkmenistan
        Tuvalu
        Uganda
        Ukraine
        United Arab Emirates
        Uruguay
        Uzbekistan
        Vanuatu
        Venezuela
        Vietnam
        Yemen
        Zambia
        Zimbabwe
        # Territories and sporting entities that are not ISO short names.
        Kosovo
        Taiwan
        Chinese Taipei
        Hong Kong
        Hong Kong, China
        West Indies
        Team GB
        Saint Lucia
        St. Lucia
        UK
        Jersey
        Guernsey
        Isle of Man
        DR Congo
        Democratic Republic of the Congo
        Puerto Rico
        Bermuda
        Cayman Islands
        Faroe Islands
        Gibraltar
        Macau
        Macao
        Cook Islands
        American Samoa
        Guam
        Aruba
        Curacao
        Curaçao
        Tahiti
        New Caledonia
        Greenland
        # Demonyms. Adjectival forms are nationalities in fixture data.
        Afghan
        Albanian
        Algerian
        Andorran
        Angolan
        Argentine
        Argentinian
        Armenian
        Australian
        Austrian
        Azerbaijani
        Bahamian
        Bahraini
        Bangladeshi
        Barbadian
        Belarusian
        Belgian
        Belizean
        Beninese
        Bhutanese
        Bolivian
        Botswanan
        Brazilian
        Bruneian
        Bulgarian
        Burkinabe
        Burundian
        Cambodian
        Cameroonian
        Canadian
        Chadian
        Chilean
        Chinese
        Colombian
        Comorian
        Congolese
        Croatian
        Cuban
        Cypriot
        Czech
        Danish
        Djiboutian
        Dominican
        Ecuadorian
        Egyptian
        Salvadoran
        Eritrean
        Estonian
        Ethiopian
        Fijian
        Finnish
        French
        Gabonese
        Gambian
        Georgian
        German
        Ghanaian
        Greek
        Grenadian
        Guatemalan
        Guinean
        Guyanese
        Haitian
        Honduran
        Hungarian
        Icelander
        Indian
        Indonesian
        Iranian
        Iraqi
        Israeli
        Italian
        Ivorian
        Ivoirian
        Jamaican
        Japanese
        Jordanian
        Kazakh
        Kenyan
        Kuwaiti
        Kyrgyz
        Laotian
        Latvian
        Lebanese
        Liberian
        Libyan
        Liechtensteiner
        Lithuanian
        Luxembourger
        Malagasy
        Malawian
        Malaysian
        Maldivian
        Malian
        Maltese
        Marshallese
        Mauritanian
        Mauritian
        Mexican
        Micronesian
        Moldovan
        Monegasque
        Mongolian
        Montenegrin
        Moroccan
        Mozambican
        Burmese
        Namibian
        Nauruan
        Nepali
        Dutch
        Nicaraguan
        Nigerien
        Nigerian
        Macedonian
        Norwegian
        Omani
        Pakistani
        Palauan
        Palestinian
        Panamanian
        Paraguayan
        Peruvian
        Filipino
        Polish
        Portuguese
        Qatari
        Romanian
        Russian
        Rwandan
        Samoan
        Saudi
        Senegalese
        Serbian
        Seychellois
        Singaporean
        Slovak
        Slovenian
        Somali
        Spanish
        Sudanese
        Surinamese
        Swedish
        Swiss
        Syrian
        Tajik
        Tanzanian
        Thai
        Togolese
        Tongan
        Tunisian
        Turkish
        Turkmen
        Tuvaluan
        Ugandan
        Ukrainian
        Emirati
        Uruguayan
        Uzbek
        Venezuelan
        Vietnamese
        Yemeni
        Zambian
        Zimbabwean
        British
        English
        Scottish
        Welsh
        Irish
        American
        Kosovar
        Taiwanese
        Hong Konger
        West Indian
        Saint Lucian
        Bermudian
        Puerto Rican
        Greenlandic
        Costa Rican
        Sri Lankan
        New Zealander
        South African
        South Sudanese
        Sierra Leonean
        Equatorial Guinean
        Papua New Guinean
        Solomon Islander
        Cape Verdean
        Central African
        Northern Irish
        """;
}
