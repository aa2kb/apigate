-- Keep default gateway creation and mirrored addresses atomic with their parent write.
CREATE FUNCTION provision_gateway() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO gateways(id,team_id,slug,name,created_at) VALUES ('gw_' || substr(NEW.id,4),NEW.id,NEW.slug,'Default',NEW.created_at);
  ELSE
    UPDATE gateways SET slug=NEW.slug WHERE id='gw_' || substr(NEW.id,4) AND slug<>NEW.slug;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER default_gateway AFTER INSERT OR UPDATE OF slug ON teams FOR EACH ROW EXECUTE FUNCTION provision_gateway();
--> statement-breakpoint
CREATE FUNCTION mirror_gateway_address() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id='gw_' || substr(NEW.team_id,4) AND NEW.slug<>OLD.slug THEN
    UPDATE teams SET slug=NEW.slug, updated_at=coalesce(NEW.slug_changed_at,updated_at) WHERE id=NEW.team_id AND slug<>NEW.slug;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER mirror_gateway_address AFTER UPDATE OF slug ON gateways FOR EACH ROW EXECUTE FUNCTION mirror_gateway_address();
--> statement-breakpoint
CREATE FUNCTION attach_default_gateway() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target text := 'gw_' || substr(NEW.team_id,4);
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'team_domains' THEN NEW.gateway_id := coalesce(NEW.gateway_id,target);
    WHEN 'integrations' THEN INSERT INTO gateway_endpoints(gateway_id,endpoint_id) VALUES (target,NEW.id);
    WHEN 'gateway_keys' THEN INSERT INTO gateway_access(gateway_id,key_id) VALUES (target,NEW.id);
  END CASE;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER default_domain BEFORE INSERT ON team_domains FOR EACH ROW EXECUTE FUNCTION attach_default_gateway();
--> statement-breakpoint
CREATE TRIGGER default_endpoint AFTER INSERT ON integrations FOR EACH ROW EXECUTE FUNCTION attach_default_gateway();
--> statement-breakpoint
CREATE TRIGGER default_access AFTER INSERT ON gateway_keys FOR EACH ROW EXECUTE FUNCTION attach_default_gateway();
--> statement-breakpoint
CREATE FUNCTION validate_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  team text;
BEGIN
  SELECT team_id INTO team FROM gateways WHERE id=NEW.gateway_id;
  IF TG_TABLE_NAME='gateway_access' THEN
    IF NOT EXISTS (SELECT FROM gateway_keys WHERE team_id=team AND id=NEW.key_id) THEN
      RAISE EXCEPTION 'Invalid gateway assignment';
    END IF;
    RETURN NEW;
  END IF;
  -- Serialize alias checks per team across route edits and link replacements.
  PERFORM id FROM teams WHERE id=team FOR UPDATE;
  IF NOT EXISTS (SELECT FROM integrations WHERE team_id=team AND id=NEW.endpoint_id) THEN
    RAISE EXCEPTION 'Invalid gateway assignment';
  END IF;
  IF EXISTS (
    SELECT FROM integrations a JOIN integrations b ON a.team_id=b.team_id AND a.route_path=b.route_path
    JOIN gateway_endpoints e ON b.id=e.endpoint_id
    WHERE a.id=NEW.endpoint_id AND b.id<>a.id AND e.gateway_id=NEW.gateway_id
      AND (a.route_method=b.route_method OR a.route_method='ANY' OR b.route_method='ANY')
  ) THEN RAISE EXCEPTION 'Gateway route conflict'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER valid_key_link BEFORE INSERT OR UPDATE ON gateway_access FOR EACH ROW EXECUTE FUNCTION validate_assignment();
--> statement-breakpoint
CREATE TRIGGER valid_endpoint_link BEFORE INSERT OR UPDATE ON gateway_endpoints FOR EACH ROW EXECUTE FUNCTION validate_assignment();
--> statement-breakpoint
CREATE FUNCTION validate_endpoint_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM id FROM teams WHERE id=NEW.team_id FOR UPDATE;
  IF EXISTS (
    SELECT FROM gateway_endpoints a JOIN gateway_endpoints b ON a.gateway_id=b.gateway_id
    JOIN integrations i ON b.endpoint_id=i.id WHERE a.endpoint_id=NEW.id AND i.id<>NEW.id
      AND i.route_path=NEW.route_path AND (i.route_method=NEW.route_method OR i.route_method='ANY' OR NEW.route_method='ANY')
  ) THEN RAISE EXCEPTION 'Gateway route conflict'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER valid_endpoint_edit BEFORE UPDATE OF route_path,route_method ON integrations FOR EACH ROW EXECUTE FUNCTION validate_endpoint_edit();
