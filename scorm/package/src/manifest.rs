//! Đọc `imsmanifest.xml`. Không cho phép DTD; chỉ nhận thực thể định sẵn và tham chiếu ký tự.

use crate::Rejection;
use quick_xml::Reader;
use quick_xml::escape::resolve_xml_entity;
use quick_xml::events::{BytesStart, Event};

const MAX_DEPTH: usize = 64;
const MAX_TITLE_CHARS: usize = 300;

pub(crate) struct Manifest {
    pub title: String,
    /// `href` của trang chạy, đã ghép `xml:base`, chưa giải mã.
    pub href: String,
    pub parameters: String,
}

#[derive(Default)]
struct Organization {
    id: String,
    title: String,
    /// (identifierref, parameters) của các item trỏ tới resource.
    items: Vec<(String, String)>,
}

#[derive(Default)]
struct State {
    stack: Vec<String>,
    scorm12_namespace: bool,
    version: Option<String>,
    default_org: String,
    organizations: Vec<Organization>,
    manifest_base: String,
    resources_base: String,
    /// (identifier, href đã ghép base)
    resources: Vec<(String, String)>,
    scos: usize,
}

impl State {
    fn start(&mut self, element: &BytesStart<'_>) -> Result<(), Rejection> {
        let name = String::from_utf8_lossy(element.local_name().as_ref()).into_owned();
        let mut attributes = Vec::new();
        for attribute in element.attributes() {
            let attribute = attribute.map_err(|_| Rejection::BadManifest)?;
            let key = String::from_utf8_lossy(attribute.key.local_name().as_ref()).into_owned();
            let value = attribute
                .unescape_value()
                .map_err(|_| Rejection::BadManifest)?;
            attributes.push((key, value.into_owned()));
        }
        let get = |wanted: &str| {
            attributes
                .iter()
                .find(|(k, _)| k.eq_ignore_ascii_case(wanted))
                .map_or("", |(_, v)| v.as_str())
                .to_owned()
        };
        if self.stack.is_empty() {
            if name != "manifest" {
                return Err(Rejection::BadManifest);
            }
            self.scorm12_namespace = attributes.iter().any(|(_, v)| v.contains("adlcp_rootv1p2"));
            self.manifest_base = get("base");
        }
        match name.as_str() {
            "schemaversion" => self.version = Some(String::new()),
            "organizations" => self.default_org = get("default"),
            "organization" => self.organizations.push(Organization {
                id: get("identifier"),
                ..Organization::default()
            }),
            "item" => {
                let reference = get("identifierref");
                if let Some(org) = self.organizations.last_mut()
                    && !reference.is_empty()
                {
                    org.items.push((reference, get("parameters")));
                }
            }
            "resources" => self.resources_base = get("base"),
            "resource" => {
                if get("scormtype").eq_ignore_ascii_case("sco") {
                    self.scos += 1;
                }
                let href = get("href");
                let full = if href.is_empty() {
                    href
                } else {
                    [
                        &self.manifest_base,
                        &self.resources_base,
                        &get("base"),
                        &href,
                    ]
                    .map(String::as_str)
                    .concat()
                };
                self.resources.push((get("identifier"), full));
            }
            _ => {}
        }
        if self.stack.len() >= MAX_DEPTH {
            return Err(Rejection::BadManifest);
        }
        self.stack.push(name);
        Ok(())
    }

    fn text(&mut self, text: &str) {
        let mut top = self.stack.iter().rev().map(String::as_str);
        match (top.next(), top.next()) {
            (Some("schemaversion"), _) => {
                if let Some(version) = self.version.as_mut() {
                    version.push_str(text);
                }
            }
            (Some("title"), Some("organization")) => {
                if let Some(org) = self.organizations.last_mut() {
                    org.title.push_str(text);
                }
            }
            _ => {}
        }
    }

    fn finish(self) -> Result<Manifest, Rejection> {
        match self.version.as_deref().map(str::trim) {
            Some("1.2") => {}
            None if self.scorm12_namespace => {}
            _ => return Err(Rejection::NotScorm12),
        }
        let org = self
            .organizations
            .iter()
            .find(|o| o.id == self.default_org)
            .or_else(|| self.organizations.first())
            .ok_or(Rejection::NoLaunchPage)?;
        if org.items.len() > 1 || self.scos > 1 {
            return Err(Rejection::MultipleSco);
        }
        let (reference, parameters) = org.items.first().ok_or(Rejection::NoLaunchPage)?;
        let href = self
            .resources
            .iter()
            .find(|(id, href)| id == reference && !href.is_empty())
            .map(|(_, href)| href.clone())
            .ok_or(Rejection::NoLaunchPage)?;
        let title: String = org.title.trim().chars().take(MAX_TITLE_CHARS).collect();
        Ok(Manifest {
            title: if title.is_empty() {
                "Gói SCORM".to_owned()
            } else {
                title
            },
            href,
            parameters: parameters.clone(),
        })
    }
}

pub(crate) fn parse(xml: &[u8]) -> Result<Manifest, Rejection> {
    let xml = xml.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(xml);
    let xml = std::str::from_utf8(xml).map_err(|_| Rejection::BadManifest)?;
    let mut reader = Reader::from_str(xml);
    let mut state = State::default();
    let mut seen_root = false;
    loop {
        match reader.read_event().map_err(|_| Rejection::BadManifest)? {
            Event::DocType(_) => return Err(Rejection::DtdNotAllowed),
            Event::Start(e) => {
                seen_root = true;
                state.start(&e)?;
            }
            Event::Empty(e) => {
                seen_root = true;
                state.start(&e)?;
                state.stack.pop();
            }
            Event::End(_) => {
                state.stack.pop();
            }
            Event::Text(e) => state.text(&e.decode().map_err(|_| Rejection::BadManifest)?),
            Event::CData(e) => state.text(&e.decode().map_err(|_| Rejection::BadManifest)?),
            Event::GeneralRef(e) => {
                if let Some(c) = e.resolve_char_ref().map_err(|_| Rejection::BadManifest)? {
                    state.text(c.encode_utf8(&mut [0; 4]));
                } else {
                    let name = e.decode().map_err(|_| Rejection::BadManifest)?;
                    state.text(resolve_xml_entity(&name).ok_or(Rejection::BadManifest)?);
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    if !seen_root || !state.stack.is_empty() {
        return Err(Rejection::BadManifest);
    }
    state.finish()
}
